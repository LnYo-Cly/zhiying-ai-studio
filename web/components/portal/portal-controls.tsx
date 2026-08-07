"use client";

import { Check } from "lucide-react";
import type { ComponentType } from "react";

export function ToolChip({ icon: Icon, label, ariaLabel, active = false, accent = false, round = false, expanded, onClick }: {
  icon: ComponentType<{ className?: string }>;
  label?: string; ariaLabel?: string; active?: boolean; accent?: boolean; round?: boolean; expanded?: boolean; onClick?: () => void;
}) {
  return <button type="button" onClick={onClick} aria-label={ariaLabel ?? label} aria-expanded={expanded} className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-3 transition duration-200 ${round ? "w-10 bg-zinc-100 px-0" : active ? "bg-zinc-100 text-zinc-950" : "hover:bg-zinc-100"}`}><Icon className={`size-4 ${accent ? "text-violet-600" : ""}`} />{label ? <span className="text-sm font-semibold">{label}</span> : null}</button>;
}

export function OptionMenu({ options, value, onSelect }: { options: Array<{ id: string; label: string }>; value: string; onSelect: (id: string) => void }) {
  return <div className="absolute bottom-[calc(100%+8px)] left-0 z-40 min-w-[148px] overflow-hidden rounded-2xl border border-[#e8dfd3] bg-white/95 p-1 shadow-[0_18px_50px_rgba(15,23,42,0.16)] backdrop-blur-xl">{options.map((option) => { const selected = option.id === value; return <button key={option.id} type="button" onClick={() => onSelect(option.id)} className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${selected ? "bg-zinc-100 text-zinc-950" : "text-zinc-700 hover:bg-zinc-50"}`}>{option.label}{selected ? <Check className="size-4" /> : null}</button>; })}</div>;
}

export function MiniNode({ className, icon: Icon, label, active = false }: { className: string; icon: ComponentType<{ className?: string }>; label: string; active?: boolean }) {
  return <div className={`absolute flex h-12 items-center gap-2 rounded-2xl border px-3 text-xs font-black shadow-2xl ${className} ${active ? "border-cyan-300/60 bg-cyan-300/16 text-cyan-100" : "border-white/12 bg-white/8 text-white/82"}`}><Icon className="size-4" />{label}</div>;
}
