"use client";

import { useEffect, useRef, useState } from "react";
import { createCanvasProject } from "@/lib/zhiying/project-workspace-api";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { canvasProjectTitle } from "./canvas/canvas-types";
import { CanvasWorkspace } from "./canvas/canvas-workspace";
import { useCollabRole } from "./hooks/use-collab-role";
import { redeemProjectShare } from "@/lib/zhiying/project-share-api";

export { DirectorDeskHost } from "./canvas/director-desk-host";
export { getMutableDownstreamVideoNodeIds } from "./canvas/director-desk-utils";

export function CreateFlow({ launch }: { launch: CanvasLaunchParams }) {
  // P2 分享链接兑换：?share=token → viewer 成员（幂等；launch.share 由页面参数传入）
  useEffect(() => {
    const token = (launch as { share?: string | null }).share;
    if (!token || !launch.projectId) return;
    void redeemProjectShare(launch.projectId, token).catch(() => undefined);
  }, [launch.projectId, (launch as { share?: string | null }).share]);
  const requestKey = launch.projectId ? `project:${launch.projectId}` : `new:${launch.prompt}`;
  const [resolvedProject, setResolvedProject] = useState({ key: requestKey, projectId: launch.projectId });
  const [projectCreationError, setProjectCreationError] = useState(false);
  const [creationAttempt, setCreationAttempt] = useState(0);
  const projectCreationRef = useRef<{ key: string; promise: ReturnType<typeof createCanvasProject> } | null>(null);
  const projectId = resolvedProject.key === requestKey ? resolvedProject.projectId : null;
  // 协作 P0：viewer 角色并入只读管道（launch.readOnly 全下游生效——连线/建节点/命令）。
  const { role: collabRole } = useCollabRole(projectId);

  useEffect(() => {
    if (launch.projectId) {
      setResolvedProject({ key: requestKey, projectId: launch.projectId });
      setProjectCreationError(false);
      return;
    }

    let cancelled = false;
    setProjectCreationError(false);
    const pending = projectCreationRef.current?.key === requestKey
      ? projectCreationRef.current.promise
      : createCanvasProject(canvasProjectTitle(launch.prompt));
    projectCreationRef.current = { key: requestKey, promise: pending };

    void pending
      .then((project) => {
        if (cancelled) return;
        const url = new URL(window.location.href);
        url.searchParams.set("projectId", project.projectId);
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        setResolvedProject({ key: requestKey, projectId: project.projectId });
      })
      .catch(() => {
        if (cancelled) return;
        projectCreationRef.current = null;
        setProjectCreationError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [creationAttempt, launch.projectId, launch.prompt, requestKey]);

  if (!projectId) {
    return (
      <main className="grid min-h-screen place-items-center bg-surface-app px-5 text-ink">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          {projectCreationError ? (
            <>
              <p className="text-sm font-bold">项目创建失败，画布尚未开始保存。</p>
              <button type="button" className="h-9 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:opacity-90" onClick={() => setCreationAttempt((value) => value + 1)}>重试</button>
            </>
          ) : (
            <>
              <div className="size-8 animate-spin rounded-full border-2 border-line border-t-ink-soft" />
              <p className="text-sm font-bold">正在创建项目...</p>
            </>
          )}
        </div>
      </main>
    );
  }

  return <CanvasWorkspace key={projectId} launch={{ ...launch, projectId, readOnly: launch.readOnly || collabRole === "viewer" }} />;
}

