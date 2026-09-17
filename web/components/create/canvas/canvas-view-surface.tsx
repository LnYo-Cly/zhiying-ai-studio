"use client";

import type { ReactNode } from "react";
import type { WorkspaceView } from "../workspace-shell";

export function CanvasViewSurface({ view, workflow, storyboard, editing, worldbook }: {
  view: WorkspaceView;
  workflow: ReactNode;
  storyboard: ReactNode;
  /** 剪辑面常驻挂载（keep-alive）：隐藏仅不可见/不接收指针，时间线与会话态保留。 */
  editing: ReactNode;
  worldbook: ReactNode;
}) {
  return (
    <div className="absolute inset-0" data-canvas-view-surface>
      <div
        className={`absolute inset-0 ${view === "workflow" ? "" : "pointer-events-none invisible"}`}
        aria-hidden={view !== "workflow"}
        data-canvas-workflow-surface
      >
        {workflow}
      </div>
      <div
        className={`absolute inset-0 z-20 ${view === "editing" ? "" : "pointer-events-none invisible"}`}
        aria-hidden={view !== "editing"}
        data-canvas-editing-surface
      >
        {editing}
      </div>
      {view === "storyboard" ? <div className="absolute inset-0 z-20">{storyboard}</div> : null}
      {view === "worldbook" ? worldbook : null}
    </div>
  );
}
