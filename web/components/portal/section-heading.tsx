export function SectionHeading({ eyebrow, title, actionLabel }: { eyebrow: string; title: string; actionLabel?: string }) {
  return <div className="flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">{eyebrow}</p><h2 id={eyebrow === "精选内容" ? "featured-title" : undefined} className="mt-2 text-xl font-semibold text-white sm:text-2xl">{title}</h2></div>{actionLabel ? <span className="text-xs text-white/55">{actionLabel}</span> : null}</div>;
}
