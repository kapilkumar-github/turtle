"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Captions, Loader2, LogOut, NotebookPen, PenTool, Video } from "lucide-react";

import { ProfileMenu } from "@/components/profile-menu";
import { EditorPane } from "@/components/room/editor-pane";
import { InterviewerStage } from "@/components/room/interviewer-stage";
import { SelfView } from "@/components/room/self-view";
import { TranscriptList } from "@/components/room/transcript-list";
import { WhiteboardPane } from "@/components/room/whiteboard-pane";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, roundName, type Interview, type TranscriptEntry } from "@/lib/api";
import { InterviewConnection, type RoomState } from "@/lib/interview-connection";
import { cn } from "@/lib/utils";

type WorkTool = "editor" | "whiteboard";
type View = "video" | "transcript";

function useDebounced<T>(fn: (v: T) => void, ms: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  return useCallback(
    (v: T) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => latest.current(v), ms);
    },
    [ms],
  );
}

export default function InterviewRoom() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [interview, setInterview] = useState<Interview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    api.interview(id).then(setInterview).catch((e) => setLoadError(e.message));
  }, [id]);

  if (loadError) {
    return (
      <Stage>
        <div className="grid flex-1 place-items-center px-6 text-center">
          <div>
            <p className="text-white/80">{loadError}</p>
            <Button className="mt-6" nativeButton={false} render={<Link href="/interviews" />}>
              Back to interviews
            </Button>
          </div>
        </div>
      </Stage>
    );
  }
  if (!interview) {
    return (
      <Stage>
        <div className="grid flex-1 place-items-center">
          <Loader2 className="size-5 animate-spin text-white/60" aria-label="Loading" />
        </div>
      </Stage>
    );
  }
  if (interview.status === "completed") {
    router.replace(`/interviews/${id}`);
    return <Stage />;
  }
  if (!joined) return <Lobby interview={interview} onJoin={() => setJoined(true)} />;
  return <Room interview={interview} />;
}

function Stage({ children }: { children?: React.ReactNode }) {
  return <div className="flex h-dvh flex-col overflow-hidden bg-stage text-white">{children}</div>;
}

// ---- lobby -------------------------------------------------------------------------

function Lobby({ interview, onJoin }: { interview: Interview; onJoin: () => void }) {
  const resumed = interview.transcript.length > 0;
  return (
    <Stage>
      <header className="flex h-16 shrink-0 items-center justify-between px-5">
        <Button
          variant="ghost"
          nativeButton={false}
          render={<Link href="/interviews" />}
          className="text-white/80 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="rotate-180" />
          Back
        </Button>
        <ProfileMenu tone="dark" />
      </header>
      <div className="grid flex-1 place-items-center px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-md text-center"
        >
          <p className="text-sm text-white/55">{roundName(interview.round)}</p>
          <h1 className="mt-2 font-display text-[38px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance">
            {resumed ? "Pick up where you left off." : "Maya is ready when you are."}
          </h1>
          <p className="mt-4 leading-relaxed text-white/65">
            Speak naturally. Pause for about a second when you finish an answer and she&apos;ll respond. Headphones
            keep her voice out of your mic.
          </p>
          <Button
            size="lg"
            onClick={onJoin}
            className="mt-8 h-12 bg-accent-signal px-7 text-base text-stage hover:bg-accent-signal/90"
          >
            {resumed ? "Rejoin interview" : "Join interview"}
          </Button>
        </motion.div>
      </div>
    </Stage>
  );
}

// ---- room --------------------------------------------------------------------------

function Room({ interview }: { interview: Interview }) {
  const router = useRouter();
  const conn = useRef<InterviewConnection | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);

  const [state, setState] = useState<RoomState>("connecting");
  const [partial, setPartial] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(interview.transcript);
  const [editor, setEditor] = useState(interview.editor);
  const [remoteEdit, setRemoteEdit] = useState(0);
  const [tool, setTool] = useState<WorkTool>("editor");
  const [view, setView] = useState<View>("video");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const sendEditor = useDebounced<string>((t) => conn.current?.sendEditor(t), 400);
  const sendWhiteboard = useDebounced<string>((t) => conn.current?.sendWhiteboard(t), 800);

  useEffect(() => {
    const c = new InterviewConnection(interview.id, {
      onState: (s) => {
        setState(s);
        if (s !== "listening") setPartial(null);
      },
      onSpeechStart: () => setPartial("…"),
      onPartial: setPartial,
      onFinal: (text) => {
        setPartial(null);
        setTranscript((t) => [...t, { role: "candidate", text, at: Date.now() / 1000 }]);
      },
      onInterviewer: (text) => setTranscript((t) => [...t, { role: "interviewer", text, at: Date.now() / 1000 }]),
      onEditor: (text) => {
        setEditor(text);
        setRemoteEdit((n) => n + 1);
      },
      onError: setError,
    });
    conn.current = c;
    c.start().catch((e: Error) => {
      setError(e.message);
      setState("error");
    });
    return () => {
      c.close();
      conn.current = null;
    };
  }, [interview.id]);

  // Transient errors fade; a dead connection keeps its explanation on screen.
  useEffect(() => {
    if (!error || state === "error") return;
    const t = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(t);
  }, [error, state]);

  async function leave() {
    setLeaving(true);
    conn.current?.end();
    await new Promise((r) => setTimeout(r, 300));
    router.push(`/interviews/${interview.id}`);
  }

  return (
    <div ref={roomRef} className="relative flex h-dvh flex-col overflow-hidden bg-stage text-white">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/8 px-3 sm:px-4">
        <Button
          variant="ghost"
          onClick={() => setConfirmExit(true)}
          className="h-9 gap-2 text-white/80 hover:bg-red-500/15 hover:text-red-300"
        >
          <LogOut className="rotate-180" />
          Exit
        </Button>
        <div className="flex min-w-0 items-center gap-3 text-sm">
          <span className="truncate text-white/80">{roundName(interview.round)}</span>
          <Elapsed since={interview.created_at} />
        </div>
        <ProfileMenu tone="dark" />
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left rail: work tools */}
        <Rail side="left" label="Work tools">
          <RailButton label="Shared editor" active={tool === "editor"} onClick={() => setTool("editor")}>
            <NotebookPen />
          </RailButton>
          <RailButton label="Whiteboard" active={tool === "whiteboard"} onClick={() => setTool("whiteboard")}>
            <PenTool />
          </RailButton>
        </Rail>

        {/* Work surface: 50% */}
        <section aria-label="Work surface" className="hidden min-w-0 flex-1 basis-1/2 text-foreground md:block">
          <div className={cn("h-full", tool !== "editor" && "hidden")}>
            <EditorPane
              value={editor}
              remoteEdit={remoteEdit}
              onChange={(t) => {
                setEditor(t);
                sendEditor(t);
              }}
            />
          </div>
          <div className={cn("h-full", tool !== "whiteboard" && "hidden")}>
            <WhiteboardPane onText={sendWhiteboard} />
          </div>
        </section>

        {/* Interviewer: 50% */}
        <section aria-label="Interviewer" className="relative min-w-0 flex-1 basis-1/2 border-l border-white/8">
          <AnimatePresence mode="wait" initial={false}>
            {view === "video" ? (
              <motion.div
                key="video"
                className="h-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <InterviewerStage conn={conn} state={state} partial={partial} />
              </motion.div>
            ) : (
              <motion.div
                key="transcript"
                className="h-full overflow-y-auto"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <TranscriptPanel entries={transcript} partial={state === "listening" ? partial : null} />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {error && (
              <motion.p
                role="alert"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="absolute inset-x-6 top-4 z-20 rounded-lg bg-[#3a1d22] px-4 py-3 text-sm text-red-100 shadow-lg ring-1 ring-red-400/30"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>
        </section>

        {/* Right rail: views */}
        <Rail side="right" label="Views">
          <RailButton label="Interviewer" active={view === "video"} onClick={() => setView("video")}>
            <Video />
          </RailButton>
          <RailButton label="Transcript" active={view === "transcript"} onClick={() => setView("transcript")}>
            <Captions />
          </RailButton>
        </Rail>
      </div>

      <SelfView
        bounds={roomRef}
        muted={muted}
        speaking={state === "listening" && !!partial}
        onToggleMute={() => {
          setMuted((m) => {
            conn.current?.setMuted(!m);
            return !m;
          });
        }}
      />

      <AnimatePresence>{state === "ended" && <EndedOverlay id={interview.id} />}</AnimatePresence>

      <Dialog open={confirmExit} onOpenChange={setConfirmExit}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>End the interview?</DialogTitle>
            <DialogDescription>Your transcript is saved. You can&apos;t rejoin an interview after it ends.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="ghost" onClick={() => setConfirmExit(false)}>
              Keep going
            </Button>
            <Button variant="destructive" onClick={leave} disabled={leaving}>
              {leaving && <Loader2 className="animate-spin" />}
              End interview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Rail({ side, label, children }: { side: "left" | "right"; label: string; children: React.ReactNode }) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex w-14 shrink-0 flex-col items-center gap-2 py-3",
        side === "left" ? "border-r border-white/8" : "border-l border-white/8",
        side === "left" && "hidden md:flex",
      )}
    >
      {children}
    </nav>
  );
}

function RailButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" aria-label={label} aria-pressed={active} onClick={onClick} />}
        className={cn(
          "relative grid size-10 place-items-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white/70 [&_svg]:size-[18px]",
          active ? "bg-white/12 text-white" : "text-white/50 hover:bg-white/6 hover:text-white/85",
        )}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor(now / 1000 - since));
  const label = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <span className="rounded-md bg-white/8 px-2 py-0.5 font-medium text-white/70 tabular-nums" aria-label={`Elapsed ${label}`}>
      {label}
    </span>
  );
}

function TranscriptPanel({ entries, partial }: { entries: TranscriptEntry[]; partial: string | null }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [entries.length, partial]);
  return (
    <div className="mx-auto max-w-[40rem] px-6 py-8 pb-40 sm:px-10">
      <h2 className="mb-8 font-display text-lg font-semibold tracking-tight">Transcript</h2>
      {entries.length || partial ? (
        <TranscriptList entries={entries} live={partial} tone="dark" />
      ) : (
        <p className="text-white/55">The conversation will appear here as you talk.</p>
      )}
      <div ref={end} />
    </div>
  );
}

function EndedOverlay({ id }: { id: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="absolute inset-0 z-40 grid place-items-center bg-stage/90 px-6 backdrop-blur-sm"
    >
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="max-w-md text-center"
      >
        <h2 className="font-display text-[34px] leading-tight font-semibold tracking-[-0.03em]">That&apos;s the interview.</h2>
        <p className="mt-3 text-white/65">Your feedback, transcript and notes are on the next page.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Button nativeButton={false} render={<Link href={`/interviews/${id}`} />} className="h-11 bg-white px-5 text-stage hover:bg-white/90">
            See your feedback
          </Button>
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href="/interviews" />}
            className="h-11 px-5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            All interviews
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
