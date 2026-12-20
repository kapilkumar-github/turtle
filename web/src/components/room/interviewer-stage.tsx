"use client";

import { useEffect, useRef } from "react";

import type { InterviewConnection, RoomState } from "@/lib/interview-connection";
import { cn } from "@/lib/utils";

const STATE_LABEL: Record<RoomState, string> = {
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  ended: "Interview complete",
  error: "Disconnected",
};

function hexPoints(r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

/**
 * The interviewer's "video": nested hexagons that swell with her voice,
 * with word-by-word captions underneath.
 */
export function InterviewerStage({
  conn,
  state,
  partial,
}: {
  conn: React.RefObject<InterviewConnection | null>;
  state: RoomState;
  partial: string | null;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const shownClip = useRef<number>(-1);

  useEffect(() => {
    let raf = 0;
    let smooth = 0;
    const loop = () => {
      const c = conn.current;
      const level = c?.level() ?? 0;
      smooth += (level - smooth) * 0.25;
      shell.current?.style.setProperty("--lvl", smooth.toFixed(3));

      const cap = c?.caption();
      const el = caption.current;
      if (el && cap) {
        if (shownClip.current !== cap.id) {
          shownClip.current = cap.id;
          el.replaceChildren(
            ...cap.words.map((w, i) => {
              const s = document.createElement("span");
              s.textContent = (i ? " " : "") + w.w;
              s.className = "transition-colors duration-150";
              return s;
            }),
          );
        }
        cap.words.forEach((w, i) => {
          const span = el.children[i] as HTMLElement | undefined;
          if (span) span.style.color = cap.elapsed >= w.start ? "rgb(255 255 255)" : "rgb(255 255 255 / 0.38)";
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [conn]);

  // Clear the interviewer caption when she stops talking.
  useEffect(() => {
    if (state !== "speaking" && caption.current && state !== "thinking") {
      shownClip.current = -1;
      caption.current.replaceChildren();
    }
  }, [state]);

  const speaking = state === "speaking";
  const thinking = state === "thinking" || state === "connecting";

  return (
    <div className="relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden px-6">
      {/* Presence */}
      <div
        ref={shell}
        className="relative grid aspect-square w-[min(56%,340px)] place-items-center"
        style={{ ["--lvl" as string]: 0 }}
      >
        <svg viewBox="-110 -110 220 220" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          {[100, 78, 56].map((r, i) => (
            <polygon
              key={r}
              points={hexPoints(r)}
              fill="none"
              strokeWidth={1.25}
              className={cn(
                "origin-center transition-[stroke] duration-500",
                speaking ? "stroke-accent-signal" : state === "listening" ? "stroke-white/30" : "stroke-white/18",
                thinking && "animate-[spin_14s_linear_infinite]",
              )}
              style={{
                transform: `scale(calc(1 + var(--lvl) * ${0.1 + i * 0.06}))`,
                opacity: speaking ? 0.35 + i * 0.22 : 0.5,
                animationDirection: i % 2 ? "reverse" : "normal",
                transformBox: "fill-box",
              }}
            />
          ))}
          <polygon
            points={hexPoints(36)}
            className={cn("transition-[fill] duration-500", speaking ? "fill-accent-signal" : "fill-white/10")}
            style={{ transform: "scale(calc(1 + var(--lvl) * 0.22))", transformBox: "fill-box", transformOrigin: "center" }}
          />
        </svg>
        <span
          className={cn(
            "relative font-display text-3xl font-semibold tracking-tight transition-colors duration-500",
            speaking ? "text-stage" : "text-white/85",
          )}
        >
          M
        </span>
      </div>

      <div className="mt-6 text-center">
        <p className="font-display text-lg font-semibold tracking-tight text-white">Maya</p>
        <p className="text-sm text-white/55">Engineering manager</p>
      </div>

      <p
        className={cn(
          "mt-4 flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-medium",
          speaking ? "bg-accent-signal/15 text-accent-signal" : "bg-white/8 text-white/70",
        )}
        role="status"
      >
        <span
          className={cn(
            "size-1.5 rounded-full",
            speaking ? "bg-accent-signal" : state === "listening" ? "bg-emerald-400" : "bg-white/50",
            (thinking || state === "listening") && "animate-pulse",
          )}
        />
        {state === "listening" && partial ? "Hearing you" : STATE_LABEL[state]}
      </p>

      {/* Captions */}
      <div className="absolute inset-x-0 bottom-0 px-6 pb-8 sm:px-10">
        <div className="mx-auto max-w-[44rem] text-center">
          <p
            ref={caption}
            aria-live="off"
            className="min-h-[1.5em] font-display text-[clamp(18px,2.1vw,24px)] leading-snug font-medium text-balance text-white"
          />
          {partial && state === "listening" && (
            <p className="mt-3 text-[15px] leading-relaxed text-white/60">
              <span className="mr-2 font-semibold text-white/80">You</span>
              {partial}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
