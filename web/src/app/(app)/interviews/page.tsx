"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, roundName, type InterviewBrief } from "@/lib/api";
import { cn } from "@/lib/utils";

const day = new Intl.DateTimeFormat(undefined, { day: "numeric" });
const month = new Intl.DateTimeFormat(undefined, { month: "short" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

function duration(i: InterviewBrief) {
  if (!i.ended_at) return null;
  const mins = Math.max(1, Math.round((i.ended_at - i.created_at) / 60));
  return `${mins} min`;
}

export default function InterviewsPage() {
  const [items, setItems] = useState<InterviewBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.interviews().then(setItems).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl pt-6 md:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[34px] leading-tight font-semibold tracking-[-0.03em]">Interviews</h1>
          <p className="mt-1 text-muted-foreground">Every round you&apos;ve practised, newest first.</p>
        </div>
        {items && items.length > 0 && (
          <Button nativeButton={false} render={<Link href="/new" />}>
            <Plus />
            New interview
          </Button>
        )}
      </div>

      <div className="mt-10">
        {error && <p className="text-destructive">{error}</p>}
        {!items && !error && (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[76px] rounded-xl" />
            ))}
          </div>
        )}
        {items && items.length === 0 && <EmptyState />}
        {items && items.length > 0 && (
          <ol className="divide-y divide-border border-y border-border">
            {items.map((i) => (
              <li key={i.id}>
                <Link
                  href={i.status === "in_progress" ? `/interview/${i.id}` : `/interviews/${i.id}`}
                  className="group grid grid-cols-[56px_1fr_auto] items-center gap-5 py-4 outline-none focus-visible:bg-muted/60 md:grid-cols-[64px_1fr_auto_auto] md:gap-8"
                >
                  <time
                    dateTime={new Date(i.created_at * 1000).toISOString()}
                    className="flex flex-col items-start leading-none"
                  >
                    <span className="font-display text-[26px] font-semibold tracking-tight tabular-nums">
                      {day.format(i.created_at * 1000)}
                    </span>
                    <span className="mt-1 text-[13px] text-muted-foreground">{month.format(i.created_at * 1000)}</span>
                  </time>
                  <div className="min-w-0">
                    <p className="font-medium">{roundName(i.round)}</p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {time.format(i.created_at * 1000)}
                      {duration(i) && `, ${duration(i)}`}
                      {`, ${i.answers} ${i.answers === 1 ? "answer" : "answers"}`}
                    </p>
                  </div>
                  {i.status === "completed" && i.feedback_status === "ready" && i.score != null ? (
                    <span className="font-display text-lg font-semibold tabular-nums">
                      {i.score.toFixed(1)}
                      <span className="text-sm font-medium text-muted-foreground">/5</span>
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "hidden rounded-full px-2.5 py-1 text-xs font-medium md:inline",
                        i.status === "in_progress"
                          ? "bg-accent-signal/15 text-accent-signal-foreground"
                          : i.feedback_status === "generating"
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {i.status === "in_progress"
                        ? "Not finished"
                        : i.feedback_status === "generating"
                          ? "Writing feedback"
                          : "Completed"}
                    </span>
                  )}
                  <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-2xl border border-dashed border-border px-8 py-14 text-center">
      <h2 className="font-display text-xl font-semibold tracking-tight">No interviews yet</h2>
      <p className="mx-auto mt-2 max-w-sm text-muted-foreground">
        Upload your resume and run a hiring-manager round. It takes about 30 minutes.
      </p>
      <Button nativeButton={false} render={<Link href="/new" />} className="mt-6">
        <Plus />
        Start your first interview
      </Button>
    </div>
  );
}
