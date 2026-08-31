"use client";

import type { ReactNode } from "react";
import type { WorkspaceView } from "../workspace-shell";

export function CanvasViewSurface({ view, workflow, storyboard, worldbook }: {
  view: WorkspaceView;
  workflow: ReactNode;
  storyboard: ReactNode;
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
      {view === "storyboard" ? <div className="absolute inset-0 z-20">{storyboard}</div> : null}
      {view === "worldbook" ? worldbook : null}
    </div>
  );
}
