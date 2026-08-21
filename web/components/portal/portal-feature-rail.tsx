import { ArrowUpRight, Image as ImageIcon } from "lucide-react";
import { useState } from "react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { LoadingSkeleton } from "./async-state";

export function PortalFeatureRail({ state, banners, onAction }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void }) {
  if (state === "error" || state === "empty") return null;
  if (state === "loading") return <div className="grid grid-cols-2 gap-3 min-[768px]:grid-cols-4 max-[540px]:grid-cols-1">{Array.from({ length: 4 }, (_, index) => <LoadingSkeleton key={index} className="h-[58px] rounded-2xl" />)}</div>;
  const items = banners.slice(0, 4);
  if (items.length === 0) return null;

  return <div className="grid grid-cols-2 gap-3 min-[768px]:grid-cols-4 max-[540px]:grid-cols-1">
    {items.map((banner) => <button key={banner.id} type="button" onClick={() => banner.action && onAction(banner.action)} className="group flex h-[58px] min-w-0 items-center gap-3 overflow-hidden rounded-2xl bg-surface-card p-1.5 pr-3 text-left transition-colors duration-150 hover:bg-surface-hover focus-visible:bg-surface-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
      <RailThumbnail banner={banner} />
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-[18px] text-ink-soft">{banner.title}</span>
      <ArrowUpRight className="size-4 shrink-0 text-ink/0 transition-colors duration-150 group-hover:text-ink group-focus-visible:text-ink" aria-hidden="true" />
    </button>)}
  </div>;
}

function RailThumbnail({ banner }: { banner: ShowcaseBanner }) {
  const [failed, setFailed] = useState(false);
  const source = banner.deliveryUrl || `/api/backend/api/v1/portal/assets/${encodeURIComponent(banner.imageAssetId)}`;
  return (
    <span className="relative grid size-[46px] shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-hover/40 text-ink-floor">
      {!failed ? <img src={source} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(true)} /> : null}
      {failed ? <ImageIcon className="size-4" aria-hidden="true" /> : null}
    </span>
  );
}
