// Browser side of an interview: streams the mic to the server, plays the
// interviewer's speech in order, and exposes timing for word-level captions.

import { SERVER_WS } from "./api";

export type RoomState = "connecting" | "listening" | "thinking" | "speaking" | "ended" | "error";

export type CaptionWord = { w: string; start: number; end: number };

export type Handlers = {
  onState: (s: RoomState) => void;
  onSpeechStart: () => void;
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onInterviewer: (text: string) => void;
  onEditor: (text: string) => void;
  onError: (message: string) => void;
};

type Clip = { id: number; start: number; duration: number; words: CaptionWord[] };

export class InterviewConnection {
  private ws: WebSocket | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelBuf: Uint8Array<ArrayBuffer> | null = null;
  private mic: { stream: MediaStream; node: AudioWorkletNode } | null = null;
  private state: RoomState = "connecting";
  private muted = false;

  private pendingMeta: { words: CaptionWord[] } | null = null;
  private decodeChain: Promise<void> = Promise.resolve();
  private nextStart = 0;
  private clips: Clip[] = [];
  private clipId = 0;
  private activeSources = 0;
  private ttsEnded = false;
  private closed = false;

  constructor(
    private interviewId: string,
    private h: Handlers,
  ) {}

  async start(): Promise<void> {
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.levelBuf = new Uint8Array(this.analyser.fftSize);
    this.analyser.connect(this.ctx.destination);
    await this.ctx.audioWorklet.addModule("/capture-worklet.js");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      throw new Error("Microphone access was blocked. Allow it in the browser's site settings and reload.");
    }
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const source = this.ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(this.ctx, "capture");
    source.connect(node);
    this.mic = { stream, node };

    const ws = new WebSocket(`${SERVER_WS}/ws/interviews/${this.interviewId}`);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onmessage = (ev) => this.onMessage(ev);
    ws.onclose = () => {
      if (!this.closed && this.state !== "ended") {
        this.setState("error");
        this.h.onError("Lost the connection to the Turtle server.");
      }
    };
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("Can't reach the Turtle server. Start it with `uv run turtle`."));
    });

    // Half duplex: the mic is sent only while the server is listening.
    node.port.onmessage = (e) => {
      if (this.state === "listening" && !this.muted && ws.readyState === WebSocket.OPEN) ws.send(e.data);
    };
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.mic?.stream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  }

  sendEditor(text: string) {
    this.sendJson({ type: "editor", text });
  }

  sendWhiteboard(text: string) {
    this.sendJson({ type: "whiteboard", text });
  }

  end() {
    this.sendJson({ type: "end" });
  }

  /** Loudness of the interviewer's voice right now, 0..1. */
  level(): number {
    if (!this.analyser || !this.levelBuf) return 0;
    this.analyser.getByteTimeDomainData(this.levelBuf);
    let sum = 0;
    for (const v of this.levelBuf) {
      const x = (v - 128) / 128;
      sum += x * x;
    }
    return Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 4);
  }

  /** The clip playing now and how far into it we are, for word highlighting. */
  caption(): { id: number; words: CaptionWord[]; elapsed: number } | null {
    if (!this.ctx) return null;
    const now = this.ctx.currentTime;
    const clip = this.clips.find((c) => now >= c.start && now < c.start + c.duration);
    return clip ? { id: clip.id, words: clip.words, elapsed: now - clip.start } : null;
  }

  close() {
    this.closed = true;
    this.mic?.stream.getTracks().forEach((t) => t.stop());
    this.mic?.node.disconnect();
    this.mic = null;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) this.ws.close();
    this.ws = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  private sendJson(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private setState(s: RoomState) {
    this.state = s;
    this.h.onState(s);
  }

  private onMessage(ev: MessageEvent) {
    if (ev.data instanceof ArrayBuffer) {
      if (this.pendingMeta) this.playClip(this.pendingMeta.words, ev.data);
      this.pendingMeta = null;
      return;
    }
    const msg = JSON.parse(ev.data);
    switch (msg.type) {
      case "state":
        this.setState(msg.state);
        break;
      case "speech_start":
        this.h.onSpeechStart();
        break;
      case "partial":
        this.h.onPartial(msg.text);
        break;
      case "final":
        this.h.onFinal(msg.text);
        break;
      case "interviewer":
        this.h.onInterviewer(msg.text);
        break;
      case "editor":
        this.h.onEditor(msg.text);
        break;
      case "tts":
        this.pendingMeta = { words: msg.words };
        break;
      case "tts_end":
        this.ttsEnded = true;
        void this.decodeChain.then(() => this.maybeFinishPlayback());
        break;
      case "ended":
        this.setState("ended");
        break;
      case "error":
        this.h.onError(msg.message);
        break;
    }
  }

  private playClip(words: CaptionWord[], wav: ArrayBuffer) {
    this.decodeChain = this.decodeChain.then(async () => {
      const ctx = this.ctx;
      if (!ctx || !this.analyser) return;
      const buffer = await ctx.decodeAudioData(wav);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.analyser);
      const start = Math.max(ctx.currentTime + 0.05, this.nextStart);
      this.nextStart = start + buffer.duration;
      this.clips.push({ id: ++this.clipId, start, duration: buffer.duration, words });
      this.activeSources++;
      src.onended = () => {
        this.activeSources--;
        this.maybeFinishPlayback();
      };
      src.start(start);
    });
  }

  private maybeFinishPlayback() {
    if (!this.ttsEnded || this.activeSources > 0) return;
    this.ttsEnded = false;
    this.clips = [];
    this.sendJson({ type: "playback_done" });
  }
}
