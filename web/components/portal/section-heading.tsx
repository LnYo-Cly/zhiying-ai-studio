export function SectionHeading({ eyebrow, title, actionLabel }: { eyebrow: string; title: string; actionLabel?: string }) {
  return <div className="flex items-end justify-between gap-4"><h2 id={eyebrow === "精选内容" ? "featured-title" : undefined} className="text-[20px] font-semibold tracking-[-0.02em] text-ink sm:text-[22px]">{title}</h2>{actionLabel ? <span className="text-xs text-ink-floor">{actionLabel}</span> : null}</div>;
}
