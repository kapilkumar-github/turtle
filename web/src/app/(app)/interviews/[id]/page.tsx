"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronDown, Loader2, RotateCcw } from "lucide-react";

import { FeedbackReport } from "@/components/report/feedback-report";
import { TranscriptList } from "@/components/room/transcript-list";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AGENT_LABEL, api, roundName, type Interview } from "@/lib/api";
import { cn } from "@/lib/utils";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" });
const POLL_MS = 3000;

export default function InterviewReportPage() {
  const { id } = useParams<{ id: string }>();
  const [interview, setInterview] = useState<Interview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agent, setAgent] = useState("Your agent");

  useEffect(() => {
    api.interview(id).then(setInterview).catch((e) => setError(e.message));
    api.settings().then((s) => setAgent(AGENT_LABEL[s.agent])).catch(() => {});
  }, [id]);

  // Feedback is written in the background; poll until it settles.
  const generating = interview?.feedback_status === "generating";
  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => {
      api.interview(id).then(setInterview).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(t);
  }, [generating, id]);

  const writeFeedback = useCallback(async () => {
    try {
      setInterview(await api.regenerateFeedback(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  const answers = interview?.transcript.filter((t) => t.role === "candidate").length ?? 0;
  const minutes =
    interview?.ended_at != null ? Math.max(1, Math.round((interview.ended_at - interview.created_at) / 60)) : null;

  return (
    <div className="mx-auto w-full max-w-3xl pt-6 md:pt-10">
      <Link
        href="/interviews"
        className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" />
        Interviews
      </Link>
      {error && <p className="mt-8 text-destructive">{error}</p>}
      {!interview && !error && <Skeleton className="mt-8 h-40 rounded-xl" />}
      {interview && (
        <>
          <h1 className="mt-4 font-display text-[34px] leading-tight font-semibold tracking-[-0.03em]">
            {roundName(interview.round)}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {when.format(interview.created_at * 1000)}
            {minutes != null && `, ${minutes} min`}
            {`, ${answers} ${answers === 1 ? "answer" : "answers"}`}
          </p>

          <div className="mt-10">
            <FeedbackState interview={interview} agent={agent} onWrite={writeFeedback} />
          </div>

          {interview.editor.trim() && (
            <Collapsible title="Shared editor">
              <pre className="overflow-x-auto rounded-xl bg-muted p-5 font-mono text-[13.5px] leading-relaxed whitespace-pre-wrap">
                {interview.editor}
              </pre>
            </Collapsible>
          )}
          <Collapsible title="Full transcript">
            {interview.transcript.length ? (
              <TranscriptList entries={interview.transcript} />
            ) : (
              <p className="text-muted-foreground">Nothing was said in this interview.</p>
            )}
          </Collapsible>
        </>
      )}
    </div>
  );
}

function FeedbackState({
  interview,
  agent,
  onWrite,
}: {
  interview: Interview;
  agent: string;
  onWrite: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const write = async () => {
    setBusy(true);
    await onWrite();
    setBusy(false);
  };

  switch (interview.feedback_status) {
    case "ready":
      return interview.feedback ? <FeedbackReport feedback={interview.feedback} /> : null;
    case "generating":
      return <Generating agent={agent} />;
    case "empty":
      return <Notice title="Nothing to score">You didn&apos;t answer any questions in this interview.</Notice>;
    case "error":
      return (
        <Notice
          title="Feedback couldn't be written"
          action={
            <Button onClick={write} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Try again
            </Button>
          }
        >
          {interview.feedback_error || "The agent stopped before finishing."}
        </Notice>
      );
    default:
      return (
        <Notice
          title="No feedback yet"
          action={
            <Button onClick={write} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              Write feedback
            </Button>
          }
        >
          {agent} will score each answer and list what to work on. It takes about a minute.
        </Notice>
      );
  }
}

function Generating({ agent }: { agent: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div aria-live="polite">
      <div className="flex items-center gap-3">
        <Loader2 className="size-5 animate-spin text-primary" />
        <p className="font-medium">{agent} is reviewing your answers</p>
        <span className="text-sm text-muted-foreground tabular-nums">{elapsed}s</span>
      </div>
      <p className="mt-1 pl-8 text-sm text-muted-foreground">
        Scoring each question and noting what to improve. Usually under a minute.
      </p>
      <div aria-hidden className="mt-8 grid gap-3">
        <div className="h-20 w-40 animate-pulse rounded-xl bg-muted" />
        {["w-full", "w-11/12", "w-3/4"].map((w, i) => (
          <div key={w} className={cn("h-3.5 animate-pulse rounded bg-muted", w)} style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
    </div>
  );
}

function Notice({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-8">
      <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 max-w-[60ch] text-muted-foreground">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-12 border-t border-border pt-6">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pt-4"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
