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

type CharacterArtworkPalette = {
  background: string;
  gradientStart: string;
  accent: string;
  face: string;
  ink: string;
  panel: string;
};

const PALETTES: CharacterArtworkPalette[] = [
  {
    background: "#18191b",
    gradientStart: "#262626",
    accent: "#d2d4d8",
    face: "#f2f2f3",
    ink: "#17181a",
    panel: "#212121",
  },
  {
    background: "#1b1b1b",
    gradientStart: "#212121",
    accent: "#f2f2f3",
    face: "#d2d4d8",
    ink: "#111214",
    panel: "#18191b",
  },
  {
    background: "#141414",
    gradientStart: "#1d1d20",
    accent: "#d2d4d8",
    face: "#f2f2f3",
    ink: "#17181a",
    panel: "#212121",
  },
  {
    background: "#111214",
    gradientStart: "#1b1b1b",
    accent: "#f2f2f3",
    face: "#d2d4d8",
    ink: "#17181a",
    panel: "#18191b",
  },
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
    <div className={cn("size-full overflow-hidden", className)} style={{ backgroundColor: palette.background }} data-character-art={variant} data-character-reference={reference}>
      <svg viewBox="0 0 240 180" className="size-full" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={palette.gradientStart} stopOpacity="0.86" />
            <stop offset="1" stopColor={palette.background} stopOpacity="0.96" />
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill={`url(#${gradientId})`} />
        {variant === "expressions" ? <ExpressionGrid palette={palette} /> : null}
        {variant === "multi-view" ? <MultiView palette={palette} /> : null}
        {variant === "face-closeup" ? <FaceCloseup palette={palette} /> : null}
        {variant === "full-body" || variant === "half-body" ? <Figure palette={palette} half={variant === "half-body"} /> : null}
      </svg>
    </div>
  );
}

function Face({ palette, x, y, scale = 1, expression = 0 }: { palette: CharacterArtworkPalette; x: number; y: number; scale?: number; expression?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle cx="0" cy="0" r="18" fill={palette.face} opacity="0.96" />
      <path d="M-18-2c1-17 35-22 38 2-6-6-11-9-19-8-7 0-12 3-19 6Z" fill={palette.ink} />
      <circle cx="-7" cy="2" r="2" fill={palette.ink} />
      <circle cx="7" cy="2" r="2" fill={palette.ink} />
      <path d={expression % 3 === 0 ? "M-6 10Q0 14 6 10" : expression % 3 === 1 ? "M-6 12Q0 8 6 12" : "M-6 11h12"} fill="none" stroke={palette.ink} strokeWidth="2" strokeLinecap="round" />
      <path d="M-17 22h34l10 28h-54Z" fill={palette.accent} opacity="0.74" />
    </g>
  );
}

function FaceCloseup({ palette }: { palette: CharacterArtworkPalette }) {
  return <g transform="translate(120 82) scale(2.1)"><Face palette={palette} x={0} y={0} scale={1.05} expression={1} /></g>;
}

function Figure({ palette, half, x = 120, y = half ? 76 : 55, scale = half ? 1 : 0.72 }: { palette: CharacterArtworkPalette; half: boolean; x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <Face palette={palette} x={0} y={-48} scale={1.15} expression={half ? 0 : 2} />
      <path d={half ? "M-30-18Q0-30 30-18l18 80h-96Z" : "M-26-18Q0-29 26-18l16 48 19 60h-28l-13-38-5 38h-20l-5-38-13 38h-28l19-60Z"} fill={palette.accent} opacity="0.42" />
      {!half ? <path d="M-23 27h46l-4 70h-15V48h-8v49h-15Z" fill={palette.ink} opacity="0.82" /> : null}
      {!half ? <path d="M-15 96h12v58h-16ZM3 96h12l7 58H6Z" fill={palette.ink} opacity="0.9" /> : null}
    </g>
  );
}

function ExpressionGrid({ palette }: { palette: CharacterArtworkPalette }) {
  return (
    <g data-expression-grid>
      {Array.from({ length: 9 }, (_, index) => {
        const x = 8 + (index % 3) * 78;
        const y = 6 + Math.floor(index / 3) * 58;
        return <g key={index} data-expression-cell><rect x={x} y={y} width="70" height="50" rx="8" fill={palette.panel} opacity="0.62" /><Face palette={palette} x={x + 35} y={y + 22} scale={0.68} expression={index} /></g>;
      })}
    </g>
  );
}

function MultiView({ palette }: { palette: CharacterArtworkPalette }) {
  return (
    <g data-multi-view>
      {[0, 1, 2, 3].map((index) => {
        const x = 8 + (index % 2) * 116;
        const y = 8 + Math.floor(index / 2) * 84;
        return <g key={index} data-multiview-panel><rect x={x} y={y} width="108" height="76" rx="8" fill={palette.panel} opacity="0.62" /><Figure palette={palette} half={index === 3} x={x + 54} y={y + 35} scale={0.2} /></g>;
      })}
    </g>
  );
}
