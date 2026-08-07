import { ImageOff } from "lucide-react";

export function MediaPlaceholder({ assetId, label, className = "" }: { assetId?: string; label: string; className?: string }) {
  return (
    <div className={`relative flex h-full min-h-0 items-end overflow-hidden bg-[#242424] p-4 text-white ${className}`} aria-label={assetId ? `${label}，资产预览待接入` : `${label}，暂无封面`}>
      <div className="absolute inset-0 opacity-60" aria-hidden="true">
        <span className="absolute left-[16%] top-[18%] h-20 w-20 rounded-[18px] border border-white/10 bg-white/[0.03]" />
        <span className="absolute right-[12%] top-[30%] h-28 w-28 rounded-full border border-white/[0.08]" />
        <span className="absolute bottom-[20%] left-[38%] h-10 w-32 rounded-full bg-white/[0.04]" />
      </div>
      <span className="relative inline-flex items-center gap-2 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white/70">
        <ImageOff className="size-3.5" aria-hidden="true" />
        {assetId ? "资产预览待接入" : "暂无封面"}
      </span>
    </div>
  );
}
