import Link from "next/link";

export function StudioBrand({ compact = false }: { compact?: boolean }) {
  const size = compact ? 30 : 32;
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2 text-ink" aria-label="知影首页">
      <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true" className="shrink-0">
        <g fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="butt" strokeLinejoin="miter">
          <path d="M96 32H32v64M160 32h64v64M32 160v64h64M224 160v64h-64" />
          <path d="M54 158 105 75h76l-57 106h78" />
        </g>
        <rect x="118" y="24" width="20" height="16" rx="2" fill="#F16B63" />
        <rect x="23" y="118" width="16" height="20" rx="2" fill="#17C7B1" />
        <rect x="118" y="216" width="20" height="16" rx="2" fill="#17C7B1" />
      </svg>
      {!compact ? <span className="text-[17px] font-black tracking-[-0.04em]">知影</span> : null}
    </Link>
  );
}
