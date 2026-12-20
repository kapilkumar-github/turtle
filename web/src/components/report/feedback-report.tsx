"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, ChevronDown } from "lucide-react";

import type { Feedback, QuestionFeedback, Verdict } from "@/lib/api";
import { cn } from "@/lib/utils";

const VERDICT_LABEL: Record<Verdict, string> = {
  strong_hire: "Strong hire",
  hire: "Hire",
  lean_hire: "Leaning hire",
  lean_no_hire: "Leaning no hire",
  no_hire: "No hire",
  strong_no_hire: "Strong no hire",
};

const POSITIVE: Verdict[] = ["strong_hire", "hire", "lean_hire"];

/** Score as five hexagons, the brand mark's cell. */
export function ScorePips({ score, className }: { score: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-[3px]", className)} role="img" aria-label={`${score} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 10 11.5" className="h-[11.5px] w-[10px]" aria-hidden>
          <polygon
            points="5,0.5 9.5,3 9.5,8.5 5,11 0.5,8.5 0.5,3"
            className={n <= score ? "fill-primary stroke-primary" : "fill-transparent stroke-muted-foreground/35"}
            strokeWidth={1}
          />
        </svg>
      ))}
    </span>
  );
}

export function FeedbackReport({ feedback }: { feedback: Feedback }) {
  return (
    <div>
      <Overview feedback={feedback} />
      {feedback.competencies.length > 0 && (
        <Section title="Competencies">
          <ul className="grid gap-5">
            {feedback.competencies.map((c) => (
              <li key={c.name} className="grid gap-1.5">
                <div className="flex items-center gap-4">
                  <span className="min-w-0 flex-1 font-medium">{c.name}</span>
                  <span className="flex w-[148px] shrink-0 gap-1" aria-hidden>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className={cn("h-1.5 flex-1 rounded-full", n <= c.score ? "bg-primary" : "bg-border")} />
                    ))}
                  </span>
                  <span className="w-8 shrink-0 text-right text-sm font-semibold tabular-nums">
                    <span className="sr-only">Score </span>
                    {c.score}/5
                  </span>
                </div>
                {c.note && <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{c.note}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Question by question" hint="Open a question to see what to change.">
        <ol className="divide-y divide-border border-y border-border">
          {feedback.questions.map((q, i) => (
            <QuestionRow key={i} q={q} />
          ))}
        </ol>
      </Section>

      <div className="mt-14 grid gap-12 border-t border-border pt-10 md:grid-cols-[1fr_1.4fr]">
        {feedback.strengths.length > 0 && (
          <section>
            <h2 className="font-display text-xl font-semibold tracking-tight">Strengths</h2>
            <ul className="mt-4 grid gap-3">
              {feedback.strengths.map((s) => (
                <li key={s} className="flex gap-3 leading-relaxed">
                  <Check className="mt-1 size-4 shrink-0 text-primary" strokeWidth={2.5} />
                  {s}
                </li>
              ))}
            </ul>
          </section>
        )}
        {feedback.improvements.length > 0 && (
          <section>
            <h2 className="font-display text-xl font-semibold tracking-tight">What to work on</h2>
            <p className="mt-1 text-sm text-muted-foreground">Most important first.</p>
            <ol className="mt-5 grid gap-6">
              {feedback.improvements.map((imp, i) => (
                <li key={imp.area} className="grid grid-cols-[28px_1fr] gap-x-3">
                  <span className="grid size-7 place-items-center rounded-full bg-accent-signal/15 text-sm font-semibold text-accent-signal-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{imp.area}</p>
                    {imp.why && <p className="mt-1 leading-relaxed text-muted-foreground">{imp.why}</p>}
                    {imp.how && (
                      <p className="mt-2 flex gap-2 leading-relaxed">
                        <ArrowRight className="mt-1 size-4 shrink-0 text-primary" />
                        {imp.how}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

function Overview({ feedback }: { feedback: Feedback }) {
  const positive = feedback.verdict ? POSITIVE.includes(feedback.verdict) : null;
  return (
    <section aria-label="Overall result" className="grid gap-8 md:grid-cols-[auto_1fr] md:gap-12">
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-[88px] leading-[0.9] font-semibold tracking-[-0.05em] tabular-nums">
          {feedback.overall.toFixed(1)}
        </span>
        <span className="font-display text-2xl font-medium text-muted-foreground">/5</span>
      </div>
      <div className="max-w-[62ch]">
        {feedback.verdict && (
          <p
            className={cn(
              "inline-flex rounded-full px-3 py-1 text-sm font-semibold",
              positive ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive",
            )}
          >
            {VERDICT_LABEL[feedback.verdict]}
          </p>
        )}
        {feedback.summary && <p className="mt-3 text-[17px] leading-relaxed">{feedback.summary}</p>}
      </div>
    </section>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-14 border-t border-border pt-10">
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function QuestionRow({ q }: { q: QuestionFeedback }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="group grid w-full grid-cols-[1fr_auto] items-start gap-4 py-5 text-left outline-none focus-visible:bg-muted/60"
      >
        <span className="min-w-0">
          <span className="block font-medium leading-snug">{q.question}</span>
          {!open && q.answer_summary && (
            <span className="mt-1 block truncate text-sm text-muted-foreground">{q.answer_summary}</span>
          )}
        </span>
        <span className="flex items-center gap-3 pt-0.5">
          <ScorePips score={q.score} />
          <span className="w-7 text-right text-sm font-semibold tabular-nums">{q.score}/5</span>
          <ChevronDown
            className={cn("size-4 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
          />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="grid gap-6 pb-7">
              {q.answer_summary && (
                <p className="max-w-[64ch] leading-relaxed">
                  <span className="font-semibold">You said: </span>
                  {q.answer_summary}
                </p>
              )}
              <div className="grid gap-6 sm:grid-cols-2">
                {q.went_well.length > 0 && <PointList title="Went well" items={q.went_well} tone="good" />}
                {q.improve.length > 0 && <PointList title="To improve" items={q.improve} tone="fix" />}
              </div>
              {q.stronger_answer && (
                <div className="border-l-2 border-accent-signal pl-4">
                  <p className="text-sm font-semibold">What a 5/5 answer covers</p>
                  <p className="mt-1 max-w-[64ch] leading-relaxed text-muted-foreground">{q.stronger_answer}</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function PointList({ title, items, tone }: { title: string; items: string[]; tone: "good" | "fix" }) {
  const Icon = tone === "good" ? Check : ArrowRight;
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2 grid gap-2">
        {items.map((it) => (
          <li key={it} className="flex gap-2.5 text-[15px] leading-relaxed">
            <Icon className={cn("mt-1 size-4 shrink-0", tone === "good" ? "text-primary" : "text-accent-signal-foreground")} />
            {it}
          </li>
        ))}
      </ul>
    </div>
  );
}
