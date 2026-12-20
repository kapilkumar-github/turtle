"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/** Shared text editor: the candidate's edits go to the interviewer; hers replace the text. */
export function EditorPane({
  value,
  onChange,
  remoteEdit,
}: {
  value: string;
  onChange: (text: string) => void;
  remoteEdit: number; // bumps when the interviewer changed the text
}) {
  const [flash, setFlash] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 2600);
    return () => clearTimeout(t);
  }, [remoteEdit]);

  const lines = Math.max(1, value.split("\n").length);

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-5">
        <h2 className="text-sm font-semibold">Shared editor</h2>
        <AnimatePresence mode="wait" initial={false}>
          {flash ? (
            <motion.span
              key="edit"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-1.5 text-[13px] font-medium text-accent-signal-foreground"
            >
              <span className="size-1.5 rounded-full bg-accent-signal" />
              Maya edited this
            </motion.span>
          ) : (
            <motion.span key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[13px] text-muted-foreground">
              Maya sees what you type
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="relative flex min-h-0 flex-1 overflow-auto">
        <div
          aria-hidden
          className="sticky left-0 shrink-0 bg-card py-5 pr-3 pl-5 text-right font-mono text-[13.5px] leading-[1.7] text-muted-foreground/60 select-none"
        >
          {Array.from({ length: lines }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <textarea
          aria-label="Shared editor"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          placeholder="Jot notes, outline an answer, or sketch a plan. Maya can read and write here."
          className="min-h-full flex-1 resize-none bg-transparent py-5 pr-6 font-mono text-[13.5px] leading-[1.7] text-foreground outline-none placeholder:text-muted-foreground/70"
          style={{ height: `calc(${lines} * 1.7em + 2.5rem)` }}
        />
      </div>
    </div>
  );
}
