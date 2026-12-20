import type { TranscriptEntry } from "@/lib/api";
import { cn } from "@/lib/utils";

export function TranscriptList({
  entries,
  live,
  tone = "light",
}: {
  entries: TranscriptEntry[];
  live?: string | null;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <ol className="grid gap-6">
      {entries.map((e, i) => (
        <li key={i} className="grid gap-1">
          <span
            className={cn(
              "text-[13px] font-semibold",
              e.role === "interviewer" ? (dark ? "text-accent-signal" : "text-primary") : dark ? "text-white/60" : "text-muted-foreground",
            )}
          >
            {e.role === "interviewer" ? "Maya" : "You"}
          </span>
          <p className={cn("text-[15.5px] leading-relaxed", dark ? "text-white/90" : "text-foreground")}>{e.text}</p>
        </li>
      ))}
      {live && (
        <li className="grid gap-1">
          <span className={cn("text-[13px] font-semibold", dark ? "text-white/60" : "text-muted-foreground")}>You</span>
          <p className={cn("text-[15.5px] leading-relaxed italic", dark ? "text-white/55" : "text-muted-foreground")}>{live}</p>
        </li>
      )}
    </ol>
  );
}
