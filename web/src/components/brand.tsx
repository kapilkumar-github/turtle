import { cn } from "@/lib/utils";

/** Turtle's mark: a shell of seven hexagons. */
export function BrandMark({ className }: { className?: string }) {
  const hex = (cx: number, cy: number) => {
    const r = 5.2;
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    }).join(" ");
  };
  const dx = 9.4;
  const dy = 8.2;
  const cells = [
    [16, 16],
    [16 - dx, 16],
    [16 + dx, 16],
    [16 - dx / 2, 16 - dy],
    [16 + dx / 2, 16 - dy],
    [16 - dx / 2, 16 + dy],
    [16 + dx / 2, 16 + dy],
  ];
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      {cells.map(([x, y], i) => (
        <polygon
          key={i}
          points={hex(x, y)}
          className={i === 0 ? "fill-accent-signal" : "fill-primary"}
          opacity={i === 0 ? 1 : 0.9}
        />
      ))}
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="font-display text-[19px] font-semibold tracking-[-0.02em]">Turtle</span>
    </span>
  );
}
