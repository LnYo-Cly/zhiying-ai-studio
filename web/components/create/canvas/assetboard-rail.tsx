"use client";

import { FolderOpen, Layers } from "lucide-react";
import type { WorkspaceView } from "@/components/create/workspace-shell";

/** 左 dock 收起后的 48px 图标窄轨：点击图标展开面板并直达对应 tab。
 *  worldbook 视图面板无 tab（展开键已在窄轨），不渲染重复入口。 */
export function AssetboardRail({ view, onOpenTab }: { view: WorkspaceView; onOpenTab: (tab: "canvas" | "assets") => void }) {
  if (view === "worldbook") return null;
  const item = "grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong";
  return (
    <>
      <button type="button" onClick={() => onOpenTab("canvas")} aria-label="画布" title="画布" className={item}>
        <Layers className="size-4" />
      </button>
      <button type="button" onClick={() => onOpenTab("assets")} aria-label="资产" title="资产" className={item}>
        <FolderOpen className="size-4" />
      </button>
    </>
  );
}
