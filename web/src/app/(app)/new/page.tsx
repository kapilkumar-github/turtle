"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, FileText, Loader2, RotateCcw, ShieldCheck, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AGENT_LABEL, api, parseResume, ROUNDS, type ResumeSummary, type RoundId } from "@/lib/api";
import { cn } from "@/lib/utils";

type Step = "read" | "redact" | "agent";
type Phase =
  | { kind: "upload"; error?: string }
  | { kind: "parsing"; file: File; step: Step; redacted: number; startedAt: number }
  | { kind: "review"; summary: ResumeSummary; redacted: number };

const ease = [0.22, 1, 0.36, 1] as const;

export default function NewInterviewPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "upload" });
  const [agent, setAgent] = useState<string>("your agent");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    api.settings().then((s) => setAgent(AGENT_LABEL[s.agent])).catch(() => {});
    return () => abort.current?.abort();
  }, []);

  async function start(file: File) {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase({ kind: "parsing", file, step: "read", redacted: 0, startedAt: Date.now() });
    try {
      for await (const ev of parseResume(file, ctrl.signal)) {
        if (ev.stage === "extracted") {
          setPhase((p) => (p.kind === "parsing" ? { ...p, step: "redact", redacted: ev.redacted } : p));
          await new Promise((r) => setTimeout(r, 500)); // let the redaction step register
          setPhase((p) => (p.kind === "parsing" ? { ...p, step: "agent" } : p));
        } else if (ev.stage === "summary") {
          setPhase((p) => ({ kind: "review", summary: ev.summary, redacted: p.kind === "parsing" ? p.redacted : 0 }));
          return;
        } else if (ev.stage === "error") {
          setPhase({ kind: "upload", error: ev.message });
          return;
        }
      }
      if (!ctrl.signal.aborted) setPhase({ kind: "upload", error: "The server stopped before finishing. Try again." });
    } catch (e) {
      if (!ctrl.signal.aborted) setPhase({ kind: "upload", error: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl pt-6 md:pt-10">
      <h1 className="font-display text-[34px] leading-tight font-semibold tracking-[-0.03em]">New interview</h1>
      <AnimatePresence mode="wait" initial={false}>
        {phase.kind === "upload" && (
          <Fade key="upload">
            <UploadStep error={phase.error} onFile={start} />
          </Fade>
        )}
        {phase.kind === "parsing" && (
          <Fade key="parsing">
            <ParsingStep
              file={phase.file}
              step={phase.step}
              redacted={phase.redacted}
              startedAt={phase.startedAt}
              agent={agent}
              onCancel={() => {
                abort.current?.abort();
                setPhase({ kind: "upload" });
              }}
            />
          </Fade>
        )}
        {phase.kind === "review" && (
          <Fade key="review">
            <ReviewStep summary={phase.summary} redacted={phase.redacted} onRestart={() => setPhase({ kind: "upload" })} />
          </Fade>
        )}
      </AnimatePresence>
    </div>
  );
}

function Fade({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduce ? 0 : -6 }}
      transition={{ duration: 0.35, ease }}
    >
      {children}
    </motion.div>
  );
}

// ---- upload ------------------------------------------------------------------

function UploadStep({ error, onFile }: { error?: string; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="mt-2">
      <p className="text-muted-foreground">Your interviewer reads your resume first, so questions are about your work.</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) onFile(f);
        }}
        className={cn(
          "mt-8 flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors",
          over ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <Upload className="size-5" />
        </span>
        <p className="mt-5 font-medium">Drop your resume here</p>
        <p className="mt-1 text-sm text-muted-foreground">PDF, .txt or .md, up to 5 MB</p>
        <Button className="mt-6" onClick={() => input.current?.click()}>
          Choose file
        </Button>
        <input
          ref={input}
          type="file"
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        Emails, phone numbers and profile links are removed before your agent reads the file, and are never shown
        here.
      </p>
    </div>
  );
}

// ---- parsing -------------------------------------------------------------------

function ParsingStep({
  file,
  step,
  redacted,
  startedAt,
  agent,
  onCancel,
}: {
  file: File;
  step: Step;
  redacted: number;
  startedAt: number;
  agent: string;
  onCancel: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const order: Step[] = ["read", "redact", "agent"];
  const at = order.indexOf(step);
  const steps: { id: Step; label: string; detail?: string }[] = [
    { id: "read", label: "Reading the file" },
    {
      id: "redact",
      label: "Removing contact details",
      detail: at > 1 ? (redacted ? `${redacted} removed` : "None found") : undefined,
    },
    {
      id: "agent",
      label: `${agent} is reading your experience`,
      detail: step === "agent" ? `${elapsed}s, usually under a minute` : undefined,
    },
  ];

  return (
    <div className="mt-8">
      <div className="flex items-center gap-3 rounded-xl bg-muted px-4 py-3">
        <FileText className="size-5 text-muted-foreground" />
        <span className="truncate text-sm font-medium">{file.name}</span>
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">{Math.ceil(file.size / 1024)} KB</span>
      </div>
      <ol className="mt-8 grid gap-5" aria-live="polite">
        {steps.map((s, i) => {
          const done = i < at;
          const active = i === at;
          return (
            <li key={s.id} className="flex items-center gap-4">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full border transition-colors duration-300",
                  done && "border-primary bg-primary text-primary-foreground",
                  active && "border-primary text-primary",
                  !done && !active && "border-border text-muted-foreground",
                )}
              >
                {done ? (
                  <Check className="size-4" strokeWidth={2.6} />
                ) : active ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <span className="text-xs tabular-nums">{i + 1}</span>
                )}
              </span>
              <div>
                <p className={cn("font-medium", !done && !active && "text-muted-foreground")}>{s.label}</p>
                {s.detail && <p className="text-sm text-muted-foreground tabular-nums">{s.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <ShimmerSummary />
      <Button variant="ghost" className="mt-6 -ml-3 text-muted-foreground" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** Placeholder lines in the shape of the summary that is coming. */
function ShimmerSummary() {
  const widths = ["w-3/4", "w-full", "w-11/12", "w-2/3"];
  return (
    <div aria-hidden className="mt-10 grid gap-3 border-t border-border pt-8">
      <div className="h-6 w-1/2 animate-pulse rounded-md bg-muted" />
      {widths.map((w, i) => (
        <div key={i} className={cn("h-3.5 animate-pulse rounded bg-muted", w)} style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

// ---- review ----------------------------------------------------------------------

function ReviewStep({
  summary,
  redacted,
  onRestart,
}: {
  summary: ResumeSummary;
  redacted: number;
  onRestart: () => void;
}) {
  const router = useRouter();
  const [round, setRound] = useState<RoundId>("manager");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function proceed() {
    setCreating(true);
    setError(null);
    try {
      const interview = await api.createInterview(round, summary);
      router.push(`/interview/${interview.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCreating(false);
    }
  }

  const meta = [summary.current_role, summary.experience_years != null ? `${summary.experience_years} years` : ""]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mt-8">
      <section aria-labelledby="summary-heading">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="summary-heading" className="font-display text-2xl leading-snug font-semibold tracking-[-0.02em] text-balance">
              {summary.headline || "Your resume"}
            </h2>
            {meta && <p className="mt-1 text-muted-foreground">{meta}</p>}
          </div>
          <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" onClick={onRestart}>
            <RotateCcw />
            Use another file
          </Button>
        </div>
        {summary.summary && <p className="mt-5 max-w-[68ch] text-[16.5px] leading-relaxed">{summary.summary}</p>}

        {summary.skills.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-2" aria-label="Skills">
            {summary.skills.map((s) => (
              <li key={s} className="rounded-full border border-border px-3 py-1 text-sm">
                {s}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-10 grid gap-10 md:grid-cols-2">
          {summary.highlights.length > 0 && <Bullets title="What stands out" items={summary.highlights} />}
          {summary.focus_areas.length > 0 && <Bullets title="What the interviewer will probe" items={summary.focus_areas} accent />}
        </div>

        <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-primary" />
          {redacted
            ? `${redacted} contact ${redacted === 1 ? "detail was" : "details were"} removed before your agent read the file.`
            : "No contact details were found in the file."}
        </p>
      </section>

      <section aria-labelledby="round-heading" className="mt-14 border-t border-border pt-10">
        <h2 id="round-heading" className="font-display text-2xl font-semibold tracking-[-0.02em]">
          Choose a round
        </h2>
        <div role="radiogroup" aria-labelledby="round-heading" className="mt-6 grid gap-2.5">
          {ROUNDS.map((r) => {
            const selected = round === r.id;
            return (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!r.available}
                onClick={() => setRound(r.id)}
                className={cn(
                  "flex items-center gap-4 rounded-xl border px-5 py-4 text-left outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  selected ? "border-primary bg-primary/[0.06]" : "border-border hover:border-foreground/25",
                  !r.available && "cursor-not-allowed opacity-55 hover:border-border",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full border-2",
                    selected ? "border-primary" : "border-muted-foreground/40",
                  )}
                >
                  {selected && <span className="size-2.5 rounded-full bg-primary" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.name}</span>
                  <span className="block text-sm text-muted-foreground">{r.blurb}</span>
                </span>
                {!r.available && <span className="shrink-0 text-xs text-muted-foreground">Coming later</span>}
              </button>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="mt-8 flex items-center gap-4">
          <Button size="lg" className="h-12 px-6 text-base" onClick={proceed} disabled={creating}>
            {creating && <Loader2 className="animate-spin" />}
            Enter the interview
          </Button>
          <p className="text-sm text-muted-foreground">You&apos;ll be asked for microphone and camera access.</p>
        </div>
      </section>
    </div>
  );
}

function Bullets({ title, items, accent }: { title: string; items: string[]; accent?: boolean }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-3 grid gap-2.5">
        {items.map((h) => (
          <li key={h} className="flex gap-3 text-[15px] leading-relaxed">
            <span
              aria-hidden
              className={cn("mt-[9px] size-1.5 shrink-0 rounded-full", accent ? "bg-accent-signal" : "bg-primary")}
            />
            {h}
          </li>
        ))}
      </ul>
    </div>
  );
}
