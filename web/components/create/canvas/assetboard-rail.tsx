"use client";

import { BookOpen, FolderOpen, Layers } from "lucide-react";
import type { WorkspaceView } from "@/components/create/workspace-shell";

/** 左缘浮动窄轨图标：普通视图直达画布/资产 tab，世界书视图提供条目目录开关。 */
export function AssetboardRail({
  view,
  onOpenTab,
  onToggleWorldbook,
}: {
  view: WorkspaceView;
  onOpenTab: (tab: "canvas" | "assets") => void;
  onToggleWorldbook?: () => void;
}) {
  const item = "grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong";
  if (view === "worldbook") {
    return (
      <button type="button" onClick={onToggleWorldbook} aria-label="世界书目录" title="世界书目录" className={item}>
        <BookOpen className="size-4" />
      </button>
    );
  }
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
