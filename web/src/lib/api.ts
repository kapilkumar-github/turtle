// Typed client for the local Turtle server. Requests go through the Next.js
// rewrite at /api; the WebSocket connects to the server directly.

export const SERVER_WS = process.env.NEXT_PUBLIC_TURTLE_WS ?? "ws://127.0.0.1:8000";

export type Profile = { name: string };

export type AgentName = "claude" | "codex" | "gemini";

export const AGENT_LABEL: Record<AgentName, string> = { claude: "Claude", codex: "Codex", gemini: "Gemini" };

export type Settings = {
  agent: AgentName;
  agent_model: string;
  stt_partial_model: string;
  stt_final_model: string;
  end_silence_ms: number;
  tts_provider: "kokoro" | "openai";
  tts_voice: string;
  tts_speed: number;
  openai_tts_base_url: string;
  openai_tts_model: string;
  openai_tts_api_key: string;
  has_openai_tts_api_key: boolean;
};

export type Options = {
  agents: Record<AgentName, boolean>;
  voices: string[];
  stt_models: string[];
};

export type ResumeSummary = {
  headline: string;
  current_role: string;
  experience_years: number | null;
  summary: string;
  skills: string[];
  highlights: string[];
  leadership: string[];
  focus_areas: string[];
};

export type RoundId = "dsa" | "hld" | "lld" | "manager";

export type TranscriptEntry = { role: "interviewer" | "candidate"; text: string; at: number };

export type FeedbackStatus = "none" | "generating" | "ready" | "error" | "empty";

export type Verdict = "strong_no_hire" | "no_hire" | "lean_no_hire" | "lean_hire" | "hire" | "strong_hire";

export type QuestionFeedback = {
  question: string;
  answer_summary: string;
  score: number;
  went_well: string[];
  improve: string[];
  stronger_answer: string;
};

export type Feedback = {
  overall: number;
  verdict: Verdict | null;
  summary: string;
  competencies: { name: string; score: number; note: string }[];
  questions: QuestionFeedback[];
  strengths: string[];
  improvements: { area: string; why: string; how: string }[];
};

export type InterviewBrief = {
  id: string;
  round: RoundId;
  status: "in_progress" | "completed";
  created_at: number;
  ended_at: number | null;
  headline: string;
  answers: number;
  feedback_status: FeedbackStatus;
  score: number | null;
};

export type Interview = Omit<InterviewBrief, "headline" | "answers" | "score"> & {
  resume: ResumeSummary;
  transcript: TranscriptEntry[];
  editor: string;
  whiteboard: string;
  feedback: Feedback | null;
  feedback_error: string | null;
};

export class ApiError extends Error {}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { "x-turtle": "1", ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Can't reach the Turtle server. Start it with `uv run turtle`.");
  }
  if (!res.ok) {
    let detail: string | null = null;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {}
    // A non-JSON 5xx comes from the Next.js proxy when the Python server is down.
    if (!detail && res.status >= 500) {
      detail = "Can't reach the Turtle server. Start it with `uv run turtle`.";
    }
    throw new ApiError(detail ?? `${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  profile: () => request<Profile | null>("/profile"),
  saveProfile: (p: Profile) => request<Profile>("/profile", json("PUT", p)),
  settings: () => request<Settings>("/settings"),
  saveSettings: (s: Partial<Settings>) => request<Settings>("/settings", json("PUT", s)),
  options: () => request<Options>("/options"),
  interviews: () => request<InterviewBrief[]>("/interviews"),
  interview: (id: string) => request<Interview>(`/interviews/${id}`),
  createInterview: (round: RoundId, resume: ResumeSummary) =>
    request<Interview>("/interviews", json("POST", { round, resume })),
  regenerateFeedback: (id: string) => request<Interview>(`/interviews/${id}/feedback`, { method: "POST" }),
};

export type ResumeEvent =
  | { stage: "extracted"; chars: number; redacted: number }
  | { stage: "summary"; summary: ResumeSummary }
  | { stage: "error"; message: string };

/** Uploads a resume and yields progress events as the server streams them. */
export async function* parseResume(file: File, signal?: AbortSignal): AsyncGenerator<ResumeEvent> {
  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch("/api/resume", {
      method: "POST",
      body: form,
      headers: { "x-turtle": "1" },
      signal,
    });
  } catch {
    if (signal?.aborted) return;
    throw new ApiError("Can't reach the Turtle server. Start it with `uv run turtle`.");
  }
  if (!res.ok || !res.body) throw new ApiError(`Upload failed (${res.status})`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<string>;
    try {
      chunk = await reader.read();
    } catch {
      if (signal?.aborted) return;
      throw new ApiError("Lost the connection to the Turtle server while your agent was reading the resume. Try again.");
    }
    const { value, done } = chunk;
    if (done) break;
    buf += value;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) yield JSON.parse(line) as ResumeEvent;
    }
  }
}

export const ROUNDS: { id: RoundId; name: string; blurb: string; available: boolean }[] = [
  {
    id: "manager",
    name: "Hiring manager",
    blurb: "Ownership, conflict, prioritization and how you lead through ambiguity.",
    available: true,
  },
  { id: "dsa", name: "Data structures & algorithms", blurb: "Live problem solving with a shared editor.", available: false },
  { id: "hld", name: "High-level design", blurb: "Design a system end to end on a whiteboard.", available: false },
  { id: "lld", name: "Low-level design", blurb: "Classes, interfaces and patterns for one component.", available: false },
];

export const roundName = (id: RoundId) => ROUNDS.find((r) => r.id === id)?.name ?? id;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
