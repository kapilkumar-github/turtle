"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

import "@excalidraw/excalidraw/index.css";

const Excalidraw = dynamic(() => import("@excalidraw/excalidraw").then((m) => m.Excalidraw), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading whiteboard" />
    </div>
  ),
});

type Element = { type: string; text?: string; isDeleted?: boolean };

/** Whiteboard; the text on it is shared with the interviewer. */
export function WhiteboardPane({ onText }: { onText: (text: string) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-5">
        <h2 className="text-sm font-semibold">Whiteboard</h2>
        <span className="text-[13px] text-muted-foreground">Maya reads the text you write here</span>
      </div>
      <div className="min-h-0 flex-1">
        <Excalidraw
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false } }}
          onChange={(elements: readonly Element[]) => {
            const text = elements
              .filter((e) => !e.isDeleted && e.type === "text" && e.text?.trim())
              .map((e) => e.text!.trim())
              .join("\n");
            onText(text);
          }}
        />
      </div>
    </div>
  );
}
