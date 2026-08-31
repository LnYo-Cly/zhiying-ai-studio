"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export type CharacterArtworkVariant = "full-body" | "face-closeup" | "expressions" | "multi-view" | "half-body";

type CharacterLibraryArtworkProps = {
  variant: CharacterArtworkVariant;
  reference: string;
  label?: string;
  className?: string;
};

const PALETTES = [
  { background: "from-cyan-950 via-slate-900 to-zinc-950", accent: "#8debf2", shadow: "#164e63" },
  { background: "from-rose-950 via-zinc-900 to-slate-950", accent: "#fda4af", shadow: "#881337" },
  { background: "from-amber-950 via-stone-900 to-zinc-950", accent: "#fcd34d", shadow: "#78350f" },
  { background: "from-violet-950 via-slate-900 to-zinc-950", accent: "#c4b5fd", shadow: "#4c1d95" },
];

function paletteFor(reference: string) {
  const index = reference.includes("ceo") || reference.includes("gentleman")
    ? 1
    : reference.includes("ancient")
      ? 2
      : reference.includes("cold")
        ? 3
        : 0;
  return PALETTES[index];
}

export function CharacterLibraryArtwork({ variant, reference, label, className }: CharacterLibraryArtworkProps) {
  const gradientId = `character-art-${useId().replaceAll(":", "")}`;
  const palette = paletteFor(reference);
  return (
    <div className={cn("size-full overflow-hidden bg-gradient-to-br", palette.background, className)} data-character-art={variant} data-character-reference={reference}>
      <svg viewBox="0 0 240 180" className="size-full" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={palette.shadow} stopOpacity="0.86" />
            <stop offset="1" stopColor="#09090b" stopOpacity="0.92" />
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill={`url(#${gradientId})`} />
        {variant === "expressions" ? <ExpressionGrid accent={palette.accent} /> : null}
        {variant === "multi-view" ? <MultiView accent={palette.accent} /> : null}
        {variant === "face-closeup" ? <FaceCloseup accent={palette.accent} /> : null}
        {variant === "full-body" || variant === "half-body" ? <Figure accent={palette.accent} half={variant === "half-body"} /> : null}
      </svg>
    </div>
  );
}

function Face({ accent, x, y, scale = 1, expression = 0 }: { accent: string; x: number; y: number; scale?: number; expression?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle cx="0" cy="0" r="18" fill="#f4c7a1" opacity="0.96" />
      <path d="M-18-2c1-17 35-22 38 2-6-6-11-9-19-8-7 0-12 3-19 6Z" fill="#18181b" />
      <circle cx="-7" cy="2" r="2" fill="#18181b" />
      <circle cx="7" cy="2" r="2" fill="#18181b" />
      <path d={expression % 3 === 0 ? "M-6 10Q0 14 6 10" : expression % 3 === 1 ? "M-6 12Q0 8 6 12" : "M-6 11h12"} fill="none" stroke="#7f1d1d" strokeWidth="2" strokeLinecap="round" />
      <path d="M-17 22h34l10 28h-54Z" fill={accent} opacity="0.74" />
    </g>
  );
}

function FaceCloseup({ accent }: { accent: string }) {
  return <g transform="translate(120 82) scale(2.1)"><Face accent={accent} x={0} y={0} scale={1.05} expression={1} /></g>;
}

function Figure({ accent, half, x = 120, y = half ? 76 : 55, scale = half ? 1 : 0.72 }: { accent: string; half: boolean; x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <Face accent={accent} x={0} y={-48} scale={1.15} expression={half ? 0 : 2} />
      <path d={half ? "M-30-18Q0-30 30-18l18 80h-96Z" : "M-26-18Q0-29 26-18l16 48 19 60h-28l-13-38-5 38h-20l-5-38-13 38h-28l19-60Z"} fill={accent} opacity="0.42" />
      {!half ? <path d="M-23 27h46l-4 70h-15V48h-8v49h-15Z" fill="#111827" opacity="0.82" /> : null}
      {!half ? <path d="M-15 96h12v58h-16ZM3 96h12l7 58H6Z" fill="#111827" opacity="0.9" /> : null}
    </g>
  );
}

function ExpressionGrid({ accent }: { accent: string }) {
  return (
    <g data-expression-grid>
      {Array.from({ length: 9 }, (_, index) => {
        const x = 8 + (index % 3) * 78;
        const y = 6 + Math.floor(index / 3) * 58;
        return <g key={index} data-expression-cell><rect x={x} y={y} width="70" height="50" rx="8" fill="#18181b" opacity="0.62" /><Face accent={accent} x={x + 35} y={y + 22} scale={0.68} expression={index} /></g>;
      })}
    </g>
  );
}

function MultiView({ accent }: { accent: string }) {
  return (
    <g data-multi-view>
      {[0, 1, 2, 3].map((index) => {
        const x = 8 + (index % 2) * 116;
        const y = 8 + Math.floor(index / 2) * 84;
        return <g key={index} data-multiview-panel><rect x={x} y={y} width="108" height="76" rx="8" fill="#18181b" opacity="0.62" /><Figure accent={accent} half={index === 3} x={x + 54} y={y + 35} scale={0.2} /></g>;
      })}
    </g>
  );
}
