"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, MicOff, Video, VideoOff } from "lucide-react";

import { useProfile } from "@/components/profile-provider";
import { initials } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Floating, draggable picture-in-picture of the candidate's camera. */
export function SelfView({
  bounds,
  muted,
  onToggleMute,
  speaking,
}: {
  bounds: React.RefObject<HTMLElement | null>;
  muted: boolean;
  onToggleMute: () => void;
  speaking: boolean;
}) {
  const { profile } = useProfile();
  const video = useRef<HTMLVideoElement>(null);
  const [camOn, setCamOn] = useState(true);
  const [camError, setCamError] = useState(false);

  useEffect(() => {
    if (!camOn) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        setCamError(false);
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => setCamError(true));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camOn]);

  const showVideo = camOn && !camError;

  return (
    <motion.div
      drag
      dragConstraints={bounds}
      dragMomentum={false}
      dragElastic={0.05}
      className={cn(
        "group absolute right-5 bottom-5 z-30 aspect-[4/3] w-[clamp(160px,16vw,248px)] cursor-grab overflow-hidden rounded-2xl bg-stage-raised shadow-[0_18px_40px_-12px_rgb(0_0_0/0.6)] ring-1 active:cursor-grabbing",
        speaking ? "ring-2 ring-emerald-400/80" : "ring-white/10",
      )}
      aria-label="Your camera"
    >
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        className={cn("size-full -scale-x-100 object-cover", !showVideo && "hidden")}
      />
      {!showVideo && (
        <div className="grid size-full place-items-center">
          <span className="grid size-14 place-items-center rounded-full bg-white/10 font-display text-lg font-semibold text-white">
            {initials(profile.name)}
          </span>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/60 to-transparent px-2.5 pt-6 pb-2">
        <span className="truncate text-[12.5px] font-medium text-white">{profile.name}</span>
        <div className="flex gap-1">
          <PipButton label={muted ? "Unmute microphone" : "Mute microphone"} active={muted} onClick={onToggleMute}>
            {muted ? <MicOff /> : <Mic />}
          </PipButton>
          <PipButton
            label={camOn ? "Turn camera off" : "Turn camera on"}
            active={!camOn}
            onClick={() => setCamOn((v) => !v)}
          >
            {camOn ? <Video /> : <VideoOff />}
          </PipButton>
        </div>
      </div>
    </motion.div>
  );
}

function PipButton({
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
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={cn(
        "grid size-7 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white [&_svg]:size-3.5",
        active ? "bg-red-500 text-white" : "bg-black/40 text-white hover:bg-black/60",
      )}
    >
      {children}
    </button>
  );
}
