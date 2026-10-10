"use client";

import { FileText, ImagePlus, Maximize2, Music2, Video, X } from "lucide-react";
import { ComposerIconButton } from "./composer-shell";

type ComposerModality = "text" | "image" | "video" | "audio";

/** Composer 头部行（对齐影策面板 header）：类型 + 生成文案 + 引用计数 + 展开/关闭。 */
export function ComposerHeader({ modality, referenceCount, onExpand, onClose }: {
  modality: ComposerModality;
  referenceCount: number;
  onExpand: () => void;
  onClose: () => void;
}) {
  const meta = modality === "text"
    ? { icon: FileText, label: "文本", expandLabel: "展开编辑" }
    : modality === "image"
      ? { icon: ImagePlus, label: "图片", expandLabel: "展开" }
      : modality === "video"
        ? { icon: Video, label: "视频", expandLabel: "展开" }
        : { icon: Music2, label: "音频", expandLabel: "展开" };
  const ModeIcon = meta.icon;
  return (
    <div className="flex h-7 shrink-0 items-center gap-1.5 px-3 pt-1">
      <ModeIcon className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
      <span className="truncate text-[12px] font-medium text-ink">{meta.label}生成</span>
      {referenceCount ? <span className="shrink-0 text-[10px] tabular-nums text-ink-floor">已连接 {referenceCount} 个素材</span> : null}
      <div className="min-w-0 flex-1" />
      <ComposerIconButton label={meta.expandLabel} className="sm:size-7" onClick={onExpand}><Maximize2 className="size-3.5" /></ComposerIconButton>
      <ComposerIconButton label="关闭" className="sm:size-7" onClick={onClose}><X className="size-3.5" /></ComposerIconButton>
    </div>
  );
}
