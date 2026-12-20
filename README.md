# Turtle

Practice mock interviews on your own machine, for free. The AI coding agent you already use (Claude Code, Codex or Gemini CLI) plays the interviewer, and you answer out loud. Speech recognition and the interviewer's voice run locally. After the interview you get a scored feedback report.

**Status: MVP.** The hiring manager round works end to end. DSA, HLD and LLD rounds are planned.

## What you get

- **Resume-aware interviews.** Upload a PDF or text resume. Your agent summarizes it and tailors its questions. Emails, phone numbers and profile links are removed first.
- **A voice conversation.** Maya, the interviewer, speaks, listens, and replies when you stop talking. Live captions and a full transcript are included.
- **An interview room.** Interviewer on one half. A shared text editor or whiteboard on the other. Your camera in a small floating frame.
- **A feedback report.** An overall score out of 5 and a hire verdict, plus scores per competency and per question. Each question shows what went well and what to improve, with a ranked list of areas to work on.
- **Local and free.** No cloud speech APIs and no API keys are required. The only network calls are your agent CLI's own model calls.

## How it works

```
Browser (Next.js, localhost:3000)
  mic ──16 kHz PCM──▶  FastAPI server (127.0.0.1:8000)
                        ├─ Silero VAD        detects when you start and stop talking
                        ├─ faster-whisper    live captions (base.en) + final transcript (small.en)
                        ├─ agent CLI         claude / codex / gemini, called headless, tools off
                        ├─ Kokoro TTS        interviewer voice, streamed sentence by sentence
                        └─ SQLite            profile, settings, interviews, feedback (./data)
  speaker ◀──WAV clips + word timings──┘
```

One interviewer turn works like this:

1. You stop talking. The server waits for a short silence (1 s by default).
2. Whisper transcribes your answer.
3. The agent CLI gets the resume summary, the transcript so far and the shared editor, and returns the next line.
4. Kokoro speaks the reply.

Turn-taking is half-duplex: the mic is ignored while Maya is speaking.

When you end the interview, the agent writes the feedback report in the background. The report page fills in when it's ready.

## Tech stack and alternatives

| Part | Default | Alternatives |
|---|---|---|
| Interviewer brain | **Claude Code CLI** (`claude -p`) | **Codex CLI** (`codex exec`), **Gemini CLI** (`gemini -p`). Pick in Settings, with an optional model name (e.g. `haiku`, `sonnet`). Antigravity has no headless CLI, so Gemini CLI stands in for it. |
| Speech to text | **faster-whisper** `small.en` for the final transcript, `base.en` for live captions (CPU, int8) | Any faster-whisper model: `tiny.en`, `base.en`, `small.en`, `medium.en`, `large-v3`. Smaller is faster, larger is more accurate. Set in Settings. |
| Voice activity detection | **Silero VAD v6** (ONNX, bundled with faster-whisper) | Pause length before Maya replies: 300–4000 ms in Settings. |
| Text to speech | **Kokoro v1.0** (ONNX, local, 82M params) with voice `am_michael` | Any Kokoro voice (picker in Settings). Or any **OpenAI-compatible `/v1/audio/speech` endpoint**: a local Chatterbox server, OpenRouter, OpenAI, etc. You give a base URL, model and optional API key. |
| Backend | **Python 3.12**, FastAPI, uvicorn, WebSockets, SQLite, pypdf | – |
| Frontend | **Next.js 16** (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, shadcn/ui (Base UI), Framer Motion, Lucide icons, Excalidraw (whiteboard) | – |
| Package managers | **uv** (Python), **npm** (web) | – |

## Requirements

| | Minimum | Notes |
|---|---|---|
| OS | macOS (Intel or Apple Silicon) or Linux | Windows is untested. WSL should work. |
| CPU / RAM | 4 cores / 8 GB | Tested on an Intel i7-9750H with 16 GB. |
| Disk | ~1.5 GB | Speech models (~1 GB) plus dependencies. |
| Python | 3.12 | `uv` installs it for you. |
| Node.js | 20 or newer | Tested on Node 24. |
| Browser | Chrome or Edge (recent) | Needs microphone access. The camera is optional. |
| Agent CLI | At least one, signed in | See step 2. |

Headphones are recommended, so the interviewer's voice doesn't leak into your mic.

## Setup

### 1. Install the tools

```bash
# uv (Python package manager), https://docs.astral.sh/uv/
curl -LsSf https://astral.sh/uv/install.sh | sh

# Node.js 20+, https://nodejs.org (or: brew install node)
node -v
```

### 2. Install and sign in to an agent CLI

You need **at least one**. Claude Code is the default.

| Agent | Install | Sign in | Check |
|---|---|---|---|
| Claude Code | `npm install -g @anthropic-ai/claude-code` | `claude auth login` | `claude auth status` |
| Codex | `npm install -g @openai/codex` | `codex login` | `codex login status` |
| Gemini CLI | `npm install -g @google/gemini-cli` | run `gemini` once and follow the prompt | `gemini -p "hi"` |

Sign in from a normal terminal. Turtle runs the CLI as you, with your existing login and plan. It makes no direct API calls and needs no API key.

### 3. Get the code

```bash
git clone https://github.com/kapilkumar-github/turtle.git
cd turtle
```

### 4. Install dependencies

```bash
uv sync                      # creates .venv with Python 3.12 and the backend packages
(cd web && npm install)      # frontend packages
```

### 5. Download the speech models (~1 GB, one time)

```bash
./scripts/download_models.sh
```

This puts files in `./models`:

- `models/kokoro/kokoro-v1.0.onnx` and `voices-v1.0.bin`: Kokoro TTS (~340 MB, from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases))
- `models/whisper/`: Whisper `base.en` and `small.en` in CTranslate2 format (~620 MB, from Hugging Face `Systran/faster-whisper-*`)

To use other Whisper models later, select them in Settings. They download on first use.

### 6. (Optional) Check the speech stack

No mic needed. This speaks a sentence with Kokoro, runs it through VAD and Whisper, and compares the text:

```bash
uv run python scripts/speech_selftest.py
```

## Run

Use two terminals, both from the project folder.

```bash
# Terminal 1: API on http://127.0.0.1:8000
uv run turtle
```

```bash
# Terminal 2: web app on http://localhost:3000
npm --prefix web run dev
```

Open **http://localhost:3000** and allow the microphone (and camera if you like).

The API does not reload on code changes. Restart `uv run turtle` after pulling updates.

### First interview

1. Enter your name on the welcome screen. It's only used for your initials.
2. Open **Settings** (profile icon, top right). Check the agent shows as installed, and pick a voice.
3. Choose **New interview**, then upload your resume (PDF, TXT or MD, up to 5 MB). Your agent reads it, which takes 15–30 s.
4. Review the summary, pick **Hiring manager**, then choose **Enter the interview**.
5. Choose **Join** and answer out loud. Maya replies after you pause.
6. Choose **Exit** (top left) when done, or let Maya wrap up after 12–16 answers. Your feedback report appears under **Interviews** within about a minute.

## Settings

All settings are changed in the app and stored in `./data/turtle.db`.

| Setting | Default | What it does |
|---|---|---|
| Agent | `claude` | Which CLI plays the interviewer and writes feedback. |
| Model | CLI default | Passed to the CLI as its model flag. A faster model (e.g. `haiku`) means quicker replies. |
| Voice engine | Kokoro | Kokoro (local) or a remote OpenAI-compatible endpoint. |
| Voice / speed | `am_michael`, 1.0× | Kokoro voice and speaking rate (0.5–2.0). |
| Remote endpoint | – | Base URL (e.g. `http://localhost:4123/v1` for Chatterbox, `https://openrouter.ai/api/v1`), model and API key. |
| Live caption model | `base.en` | Whisper model for captions while you talk. |
| Transcript model | `small.en` | Whisper model for your final answer, which the agent sees. |
| Pause before reply | 1000 ms | Silence that marks the end of your answer. |

### Using Chatterbox or another remote voice

Run any server that implements OpenAI's `POST /v1/audio/speech` and returns WAV. For example, [Chatterbox TTS API](https://github.com/travisvn/chatterbox-tts-api) listens on port 4123. Then in Settings:

1. Pick **Remote endpoint** as the voice engine.
2. Enter the base URL ending in `/v1`, the model name, and an API key if needed.

## Latency and performance

Every turn logs a breakdown in the API terminal:

```
turn timing: reply starts 9.8s after you stop = silence wait 1.0s + stt 1.9s (...) + agent 5.6s (claude) + first sentence tts 1.3s
```

The agent call is usually the slowest part, because each turn starts the CLI fresh. To speed things up:

- Set a faster agent model in Settings (e.g. `haiku`).
- Use `base.en` as the transcript model. It is roughly 3× faster than `small.en`, with slightly lower accuracy.
- Lower the pause before reply to 600–800 ms.
- Close heavy apps and keep the laptop cool and plugged in. All speech runs on the CPU, and thermal throttling can make it 3–5× slower. On macOS, `pmset -g therm` shows the CPU speed limit.

## Privacy and security

- **Resumes.** Emails, phone numbers, URLs and profile links (LinkedIn, GitHub, etc.) are removed before the text reaches the agent (`src/turtle_app/privacy.py`). The agent is told to leave out names and personal details, and its summary is filtered again. The app never displays contact details.
- **Your data.** Everything is stored in `./data/turtle.db` on your machine: profile, settings, transcripts, shared notes and feedback. Audio is never saved. Delete the `data` folder to wipe it.
- **Network.** Speech runs locally. Text sent to the agent goes wherever that CLI sends it (Anthropic, OpenAI or Google), under your own account.
- **Remote TTS key.** If you set one, it is stored in plain text in the local database.
- **API.** Binds to `127.0.0.1` only. It accepts requests only from the app's origin (`localhost:3000`), and changes need a custom header, so other websites can't drive it.

## Troubleshooting

| Problem | Fix |
|---|---|
| "claude is not signed in (OAuth session expired)" | Run `claude auth login` (or `codex login` / `gemini`) in a terminal, then try again. Start `uv run turtle` from that same normal terminal, not from inside another app's sandbox. |
| Agent shows "not installed" in Settings | The CLI isn't on the `PATH` of the terminal running `uv run turtle`. Check with `which claude`. |
| "Network error" or a timeout while reading the resume | Make sure the API is running on port 8000. Agent calls can take up to 3 minutes. The web proxy allows 4 minutes. |
| `Kokoro model files are missing` | Run `./scripts/download_models.sh`. |
| `onnxruntime` fails to install on an Intel Mac | It is pinned to `<1.24`, the last line with macOS x86_64 wheels. Run `uv sync` again with the provided `uv.lock`. |
| Maya hears herself or interrupts | Use headphones, or raise the pause before reply. |
| Mic not working | Use Chrome or Edge on `http://localhost:3000` (not a LAN IP; browsers block mics on non-secure origins). Check the site's mic permission. |
| Replies are slow | See [Latency and performance](#latency-and-performance). |
| Feedback stuck on "couldn't be written" | Usually a sign-in or timeout problem with the agent. Fix it, then choose **Try again** on the report. |
| Port 8000 or 3000 already in use | Stop the other process, or find it with `lsof -i :8000`. |

## Project layout

```
pyproject.toml, uv.lock     Python project (uv)
scripts/
  download_models.sh        fetches Kokoro + Whisper into ./models
  speech_selftest.py        offline check of TTS → VAD → STT
src/turtle_app/
  app.py                    REST API, interview WebSocket, turn-taking, feedback jobs
  interviewer.py            round prompts; one agent call per interviewer turn
  feedback.py               scoring rubric and feedback report prompt
  agents.py                 Claude / Codex / Gemini CLI adapters
  resume.py                 PDF/text extraction and resume summary
  privacy.py                contact-detail redaction
  stt.py, vad.py, tts.py, speech.py   local speech models
  store.py                  SQLite storage
  settings.py               paths, constants, settings model
web/                        Next.js app
  src/app/(app)/            shell: interviews list, report, new interview, settings
  src/app/interview/[id]/   interview room
  src/components/           brand, profile, room panes, feedback report
  src/lib/api.ts            typed API client
  src/lib/interview-connection.ts   mic capture, playback, caption timing
  public/capture-worklet.js         mic resampling to 16 kHz
models/                     downloaded speech models (git-ignored)
data/                       local database (git-ignored)
```

## Roadmap

- DSA round with a code editor and test runner
- HLD and LLD rounds built around the whiteboard
- Streaming agent replies, so speech starts on the first sentence
- Word timings aligned to the audio for more precise captions

## Notes

- Captions for the interviewer use word timings estimated from character counts, not aligned to the audio.
- The agent is called stateless with the full transcript each turn, so long interviews make slightly slower turns.
- Claude Code is called with `--setting-sources project` and no tools, so your personal hooks, plugins and MCP servers don't affect the interviewer.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The downloaded models have their own licenses: Kokoro (Apache 2.0), Whisper (MIT) and Silero VAD (MIT).
