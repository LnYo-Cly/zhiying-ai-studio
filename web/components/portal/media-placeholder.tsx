import { ImageOff } from "lucide-react";
import { useState } from "react";

export function MediaPlaceholder({ assetId, deliveryUrl, mediaKind = "image", label, className = "" }: { assetId?: string; deliveryUrl?: string; mediaKind?: "image" | "video" | "audio"; label: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const source = deliveryUrl ?? (assetId ? `/api/backend/api/v1/portal/assets/${encodeURIComponent(assetId)}` : undefined);
  if (source && !failed) {
    return <div className={`relative h-full min-h-0 overflow-hidden bg-surface-deep ${className}`}>
      {mediaKind === "video" ? <video src={source} className="size-full object-cover" controls={false} muted playsInline preload="metadata" onError={() => setFailed(true)} aria-label={label} /> : mediaKind === "audio" ? <div className="flex size-full items-center justify-center p-4"><audio src={source} className="w-full" controls preload="metadata" onError={() => setFailed(true)} aria-label={label} /></div> : <img src={source} alt={label} loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(true)} />}
    </div>;
  }
  return (
    <div className={`relative flex h-full min-h-0 items-center justify-center overflow-hidden bg-surface-deep p-4 text-ink-muted ${className}`} aria-label={failed ? `${label}，资产加载失败` : assetId ? `${label}，资产预览不可用` : `${label}，暂无封面`}>
      <span className="inline-flex items-center gap-2 rounded-full border border-line-soft bg-surface-panel/50 px-2.5 py-1 text-[11px] font-medium text-ink-muted">
        <ImageOff className="size-3.5" aria-hidden="true" />
        {failed ? "资产加载失败" : assetId ? "暂无预览" : "暂无封面"}
      </span>
    </div>
  );
}
