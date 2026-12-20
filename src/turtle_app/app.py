"""FastAPI server: REST API for the app plus one WebSocket per interview.

Interview WebSocket, client -> server
    binary: 16 kHz mono int16 PCM from the mic
    {"type": "playback_done"}                 interviewer audio finished playing
    {"type": "editor", "text": str}           candidate changed the shared editor
    {"type": "whiteboard", "text": str}       text currently on the whiteboard
    {"type": "end"}                           candidate left the interview

Server -> client
    {"type": "state", "state": "listening" | "thinking" | "speaking"}
    {"type": "speech_start"}
    {"type": "partial", "text": str}          live caption of the candidate
    {"type": "final", "text": str}            candidate's turn, transcribed
    {"type": "interviewer", "text": str}      interviewer's full turn, for the transcript
    {"type": "editor", "text": str}           interviewer changed the shared editor
    {"type": "tts", "text", "duration", "words"}  followed by one binary WAV clip
    {"type": "tts_end"}
    {"type": "ended"}
    {"type": "error", "message": str}
"""

import asyncio
import json
import logging
import time
from collections import deque
from contextlib import asynccontextmanager

import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import agents, feedback, interviewer, resume, store
from .privacy import redact
from .settings import (
    ALLOWED_ORIGINS,
    KOKORO_MODEL,
    KOKORO_VOICES,
    MAX_UTTERANCE_S,
    PARTIAL_INTERVAL_S,
    VAD_END_THRESHOLD,
    VAD_START_THRESHOLD,
    Settings,
)
from .speech import Speech
from .tts import split_sentences
from .vad import CHUNK, SAMPLE_RATE, StreamingVAD

log = logging.getLogger("turtle")

CHUNK_MS = CHUNK * 1000 // SAMPLE_RATE  # 32
PREROLL_CHUNKS = 10  # keep ~320 ms before speech starts
MIN_VOICED_MS = 250  # shorter bursts are treated as noise
ROUNDS = {"manager"}  # rounds that can be started today

speech = Speech()


class Session:
    def __init__(self, ws: WebSocket, interview: dict, settings: Settings) -> None:
        self.ws = ws
        self.interview = interview
        self.settings = settings
        self.stt = speech.stt(settings)
        self.tts = speech.tts(settings)
        self.vad = StreamingVAD()
        self.editor = interview["editor"]
        self.whiteboard = interview["whiteboard"]
        self.state = "listening"
        self.ending = False
        self._send_lock = asyncio.Lock()
        self._turn = 0
        self._turn_task: asyncio.Task | None = None
        self._timing: dict | None = None
        self._partial_task: asyncio.Task | None = None
        self._clear_buffers()

    # ---- plumbing -------------------------------------------------------

    def _clear_buffers(self) -> None:
        self._pending = np.zeros(0, dtype=np.float32)
        self._preroll: deque[np.ndarray] = deque(maxlen=PREROLL_CHUNKS)
        self._speech: list[np.ndarray] = []
        self._speaking = False
        self._silent_chunks = 0
        self._voiced_chunks = 0
        self._last_partial = 0.0

    async def send(self, msg: dict | bytes) -> None:
        async with self._send_lock:
            if isinstance(msg, bytes):
                await self.ws.send_bytes(msg)
            else:
                await self.ws.send_text(json.dumps(msg))

    async def set_state(self, state: str) -> None:
        self.state = state
        await self.send({"type": "state", "state": state})

    async def listen(self) -> None:
        self._clear_buffers()
        self.vad.reset()
        await self.set_state("listening")

    def _record(self, role: str, text: str) -> None:
        self.interview["transcript"].append({"role": role, "text": text, "at": time.time()})
        store.update_interview(self.interview["id"], transcript=self.interview["transcript"])

    # ---- lifecycle ------------------------------------------------------

    async def start(self) -> None:
        transcript = self.interview["transcript"]
        if not transcript or transcript[-1]["role"] == "candidate":
            self._turn_task = asyncio.create_task(self._interviewer_turn())
        else:
            await self.listen()

    async def on_event(self, event: dict) -> None:
        kind = event.get("type")
        if kind == "playback_done" and self.state == "speaking":
            if self.ending:
                await self.finish()
            else:
                await self.listen()
        elif kind == "editor" and isinstance(event.get("text"), str):
            self.editor = event["text"][:50000]
            store.update_interview(self.interview["id"], editor=self.editor)
        elif kind == "whiteboard" and isinstance(event.get("text"), str):
            self.whiteboard = event["text"][:20000]
            store.update_interview(self.interview["id"], whiteboard=self.whiteboard)
        elif kind == "end":
            await self.finish()

    async def finish(self) -> None:
        if self.state == "ended":
            return
        store.update_interview(self.interview["id"], status="completed", ended_at=time.time())
        self.state = "ended"
        start_feedback(self.interview["id"])
        await self.send({"type": "ended"})

    def close(self) -> None:
        for task in (self._turn_task, self._partial_task):
            if task and not task.done():
                task.cancel()

    # ---- candidate audio ------------------------------------------------

    async def on_audio(self, data: bytes) -> None:
        if self.state != "listening":
            return
        samples = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768.0
        self._pending = np.concatenate([self._pending, samples])
        while len(self._pending) >= CHUNK and self.state == "listening":
            chunk, self._pending = self._pending[:CHUNK], self._pending[CHUNK:]
            await self._step(chunk)

    async def _step(self, chunk: np.ndarray) -> None:
        prob = self.vad(chunk)
        if not self._speaking:
            self._preroll.append(chunk)
            if prob >= VAD_START_THRESHOLD:
                self._speaking = True
                self._speech = list(self._preroll)
                self._silent_chunks = 0
                self._voiced_chunks = 1
                self._last_partial = time.monotonic()
                await self.send({"type": "speech_start"})
            return

        self._speech.append(chunk)
        if prob < VAD_END_THRESHOLD:
            self._silent_chunks += 1
        else:
            self._silent_chunks = 0
            self._voiced_chunks += 1

        duration_s = len(self._speech) * CHUNK / SAMPLE_RATE
        if (
            self._silent_chunks * CHUNK_MS >= self.settings.end_silence_ms
            or duration_s >= MAX_UTTERANCE_S
        ):
            await self._end_turn()
            return

        now = time.monotonic()
        partial_idle = self._partial_task is None or self._partial_task.done()
        if partial_idle and now - self._last_partial >= PARTIAL_INTERVAL_S:
            self._last_partial = now
            # Live captions only need the recent past; cap the window to keep them fast.
            audio = np.concatenate(self._speech[-int(20 * SAMPLE_RATE / CHUNK):])
            self._partial_task = asyncio.create_task(self._partial(audio, self._turn))

    async def _partial(self, audio: np.ndarray, turn: int) -> None:
        text = await asyncio.to_thread(self.stt.partial.transcribe, audio)
        if text and turn == self._turn and self.state == "listening":
            await self.send({"type": "partial", "text": text})

    async def _end_turn(self) -> None:
        voiced_ms = self._voiced_chunks * CHUNK_MS
        audio = np.concatenate(self._speech)
        self._turn += 1  # stale partials for this turn are dropped
        if voiced_ms < MIN_VOICED_MS:
            await self.listen()
            return
        self._clear_buffers()
        await self.set_state("thinking")
        # Seconds spent on each stage of this turn, logged once the reply is synthesized.
        self._timing = {
            "silence_wait": self.settings.end_silence_ms / 1000,
            "speech": len(audio) / SAMPLE_RATE,
            "_t0": time.monotonic(),
        }
        self._turn_task = asyncio.create_task(self._candidate_turn(audio))

    async def _candidate_turn(self, audio: np.ndarray) -> None:
        try:
            t = time.monotonic()
            text = await asyncio.to_thread(self.stt.final.transcribe, audio)
            self._timing["stt"] = time.monotonic() - t
        except Exception as e:
            log.exception("transcription failed")
            await self.send({"type": "error", "message": f"Transcription failed: {e}"})
            await self.listen()
            return
        if not text:
            await self.listen()
            return
        await self.send({"type": "final", "text": text})
        self._record("candidate", text)
        await self._interviewer_turn()

    # ---- interviewer ----------------------------------------------------

    async def _interviewer_turn(self) -> None:
        try:
            await self.set_state("thinking")
            if not self._timing:  # opening turn: no candidate speech
                self._timing = {"_t0": time.monotonic()}
            t = time.monotonic()
            turn = await interviewer.next_turn(
                self.interview, self.editor, self.whiteboard, self.settings
            )
            self._timing["agent"] = time.monotonic() - t
            if turn.editor is not None:
                self.editor = turn.editor
                store.update_interview(self.interview["id"], editor=self.editor)
                await self.send({"type": "editor", "text": self.editor})
            self._record("interviewer", turn.say)
            await self.send({"type": "interviewer", "text": turn.say})
            self.ending = turn.end
            await self.speak(turn.say)
        except WebSocketDisconnect:
            pass
        except Exception as e:
            log.exception("interviewer turn failed")
            await self.send({"type": "error", "message": str(e)})
            await self.listen()

    async def speak(self, text: str) -> None:
        await self.set_state("speaking")
        timing = self._timing or {"_t0": time.monotonic()}
        tts_total = spoken = 0.0
        for i, sentence in enumerate(split_sentences(text)):
            t = time.monotonic()
            clip = await asyncio.to_thread(self.tts.synthesize, sentence)
            tts_total += time.monotonic() - t
            spoken += clip.duration
            if i == 0:
                timing["tts_first"] = time.monotonic() - t
                timing["to_first_audio"] = time.monotonic() - timing["_t0"]
            await self.send(
                {"type": "tts", "text": clip.text, "duration": clip.duration, "words": clip.words}
            )
            await self.send(clip.wav)
        await self.send({"type": "tts_end"})
        timing["tts_total"], timing["tts_spoken"] = tts_total, spoken
        self._log_timing(timing)
        self._timing = None
        # The client reports playback_done; then we listen (or finish).

    def _log_timing(self, t: dict) -> None:
        """One line per turn: where the wait between 'you stopped' and 'she speaks' went."""
        parts = []
        if "silence_wait" in t:
            parts.append(f"silence wait {t['silence_wait']:.1f}s")
        if "stt" in t:
            parts.append(f"stt {t['stt']:.1f}s ({t['speech']:.1f}s audio, {self.settings.stt_final_model})")
        if "agent" in t:
            parts.append(f"agent {t['agent']:.1f}s ({self.settings.agent})")
        if "tts_first" in t:
            parts.append(f"first sentence tts {t['tts_first']:.1f}s")
        total = t.get("to_first_audio", 0) + t.get("silence_wait", 0)
        log.info(
            "turn timing: reply starts %.1fs after you stop = %s; tts %.1fs for %.1fs of speech",
            total, " + ".join(parts), t.get("tts_total", 0), t.get("tts_spoken", 0),
        )


# ---- feedback -------------------------------------------------------------------

_feedback_tasks: dict[str, asyncio.Task] = {}


def start_feedback(iid: str) -> None:
    """Writes the report in the background; the app polls the interview for its status."""
    if iid in _feedback_tasks:
        return  # already running
    interview = store.get_interview(iid)
    if not interview or not feedback.has_answers(interview):
        store.update_interview(iid, feedback_status="empty", feedback_error=None)
        return
    store.update_interview(iid, feedback_status="generating", feedback_error=None)
    _feedback_tasks[iid] = asyncio.create_task(_write_feedback(iid))


async def _write_feedback(iid: str) -> None:
    try:
        report = await feedback.generate(store.get_interview(iid), store.get_settings())
        store.update_interview(iid, feedback=report, feedback_status="ready", feedback_error=None)
    except (agents.AgentError, feedback.FeedbackError) as e:
        store.update_interview(iid, feedback_status="error", feedback_error=str(e))
    except Exception as e:
        log.exception("feedback failed")
        store.update_interview(iid, feedback_status="error", feedback_error=f"Unexpected error: {e}")
    finally:
        _feedback_tasks.pop(iid, None)


@asynccontextmanager
async def lifespan(app: FastAPI):
    store.fail_interrupted_feedback()

    async def warm() -> None:
        try:
            s = store.get_settings()
            await asyncio.to_thread(speech.stt, s)
            if KOKORO_MODEL.exists():
                await asyncio.to_thread(speech.kokoro)
            log.info("speech models ready")
        except Exception:
            log.exception("could not load speech models")

    task = asyncio.create_task(warm())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def same_site_only(request: Request, call_next):
    """Block other websites from driving the local API (CSRF / drive-by agent runs)."""
    if request.url.path.startswith("/api") and request.method != "GET":
        origin = request.headers.get("origin")
        if (origin and origin not in ALLOWED_ORIGINS) or request.headers.get("x-turtle") != "1":
            return JSONResponse({"detail": "Forbidden"}, status_code=403)
    return await call_next(request)


# ---- profile & settings ---------------------------------------------------


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=80)


@app.get("/api/profile")
def get_profile():
    return store.get_profile()


@app.put("/api/profile")
def put_profile(p: Profile):
    profile = {"name": p.name.strip()}
    store.put_profile(profile)
    return profile


def _public_settings(s: Settings) -> dict:
    data = s.model_dump()
    data["openai_tts_api_key"] = ""
    data["has_openai_tts_api_key"] = bool(s.openai_tts_api_key)
    return data


@app.get("/api/settings")
def get_settings():
    return _public_settings(store.get_settings())


@app.put("/api/settings")
def put_settings(body: dict):
    current = store.get_settings()
    body = {k: v for k, v in body.items() if k in Settings.model_fields}
    if not body.get("openai_tts_api_key"):
        body.pop("openai_tts_api_key", None)  # blank means keep the saved key
    try:
        updated = Settings.model_validate({**current.model_dump(), **body})
    except ValueError as e:
        raise HTTPException(422, str(e))
    store.put_settings(updated)
    return _public_settings(updated)


@app.get("/api/options")
def get_options():
    voices: list[str] = []
    if KOKORO_VOICES.exists():
        try:
            with np.load(KOKORO_VOICES) as archive:  # names only; no model load
                voices = sorted(archive.files)
        except Exception:
            log.exception("could not list voices")
    return {
        "agents": agents.available(),
        "voices": voices,
        "stt_models": ["tiny.en", "base.en", "small.en", "medium.en"],
    }


# ---- resume -----------------------------------------------------------------


@app.post("/api/resume")
async def parse_resume(file: UploadFile):
    """Streams NDJSON progress: extracted -> summary (or error)."""
    data = await file.read(resume.MAX_BYTES + 1)
    settings = store.get_settings()

    async def events():
        try:
            text = resume.extract_text(data, file.filename or "")
            removed = text.count("[removed]")
            yield json.dumps(
                {"stage": "extracted", "chars": len(text), "redacted": redact(text).count("[removed]") - removed}
            ) + "\n"
            summary = await resume.summarize(text, settings)
            yield json.dumps({"stage": "summary", "summary": summary}) + "\n"
        except (resume.ResumeError, agents.AgentError) as e:
            yield json.dumps({"stage": "error", "message": str(e)}) + "\n"
        except Exception as e:
            log.exception("resume parse failed")
            yield json.dumps({"stage": "error", "message": f"Unexpected error: {e}"}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson")


# ---- interviews ---------------------------------------------------------------


class NewInterview(BaseModel):
    round: str
    resume: dict


def _brief(i: dict) -> dict:
    return {
        "id": i["id"],
        "round": i["round"],
        "status": i["status"],
        "created_at": i["created_at"],
        "ended_at": i["ended_at"],
        "headline": (i["resume"] or {}).get("headline", ""),
        "answers": sum(1 for t in i["transcript"] if t["role"] == "candidate"),
        "feedback_status": i["feedback_status"],
        "score": (i["feedback"] or {}).get("overall"),
    }


@app.get("/api/interviews")
def list_interviews():
    return [_brief(i) for i in store.list_interviews()]


@app.post("/api/interviews")
def create_interview(body: NewInterview):
    if body.round not in ROUNDS:
        raise HTTPException(400, f"The {body.round} round is not available yet")
    return store.create_interview(body.round, body.resume)


@app.get("/api/interviews/{iid}")
def get_interview(iid: str):
    interview = store.get_interview(iid)
    if not interview:
        raise HTTPException(404, "Interview not found")
    return interview


@app.post("/api/interviews/{iid}/feedback")
async def regenerate_feedback(iid: str):
    interview = store.get_interview(iid)
    if not interview:
        raise HTTPException(404, "Interview not found")
    if interview["status"] != "completed":
        raise HTTPException(409, "Finish the interview before asking for feedback")
    start_feedback(iid)
    return store.get_interview(iid)


@app.websocket("/ws/interviews/{iid}")
async def interview_socket(ws: WebSocket, iid: str) -> None:
    # Browsers let any site open a WebSocket to localhost; only accept our own app.
    if ws.headers.get("origin", "") not in ALLOWED_ORIGINS:
        await ws.close(code=1008)
        return
    interview = store.get_interview(iid)
    if not interview:
        await ws.close(code=4404)
        return
    await ws.accept()
    if interview["status"] != "in_progress":
        await ws.send_text(json.dumps({"type": "ended"}))
        await ws.close()
        return
    try:
        session = await asyncio.to_thread(Session, ws, interview, store.get_settings())
    except Exception as e:
        log.exception("could not start session")
        await ws.send_text(json.dumps({"type": "error", "message": f"Speech models not ready: {e}"}))
        await ws.close()
        return
    await session.start()
    try:
        while True:
            msg = await ws.receive()
            if msg["type"] == "websocket.disconnect":
                break
            if msg.get("bytes") is not None:
                await session.on_audio(msg["bytes"])
            elif msg.get("text"):
                await session.on_event(json.loads(msg["text"]))
    except WebSocketDisconnect:
        pass
    finally:
        session.close()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    uvicorn.run(app, host="127.0.0.1", port=8000)
