"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthError } from "@/lib/auth/auth-client";
import { createCanvasProject, loadWorkspaceRevision } from "@/lib/zhiying/project-workspace-api";
import { forgetLastProjectId, readLastProjectId, writeLastProjectId } from "@/lib/zhiying/canvas-continuation";
import { fetchPortalOverview, type RecentProject } from "@/components/portal/portal-api";
import { WorkspaceProjectShelf } from "@/components/portal/workspace-project-shelf";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { canvasProjectTitle } from "./canvas/canvas-types";
import { CanvasWorkspace } from "./canvas/canvas-workspace";
import { useCollabRole } from "./hooks/use-collab-role";
import { redeemProjectShare } from "@/lib/zhiying/project-share-api";

export { getMutableDownstreamVideoNodeIds } from "./canvas/director-desk-utils";

type ProjectPicker = { key: string; state: "ready" | "error"; projects: RecentProject[] };
type ResolvedProject = { key: string; projectId: string | null; fresh: boolean };

export function CreateFlow({ launch }: { launch: CanvasLaunchParams }) {
  // P2 分享链接兑换：?share=token → viewer 成员（幂等；launch.share 由页面参数传入）
  useEffect(() => {
    const token = (launch as { share?: string | null }).share;
    if (!token || !launch.projectId) return;
    void redeemProjectShare(launch.projectId, token).catch(() => undefined);
  }, [launch.projectId, (launch as { share?: string | null }).share]);
  const requestKey = launch.projectId ? `project:${launch.projectId}` : launch.forceNew ? `create:${launch.prompt}` : `new:${launch.prompt}`;
  const [resolvedProject, setResolvedProject] = useState<ResolvedProject>({ key: requestKey, projectId: launch.projectId, fresh: false });
  const [projectCreationError, setProjectCreationError] = useState(false);
  const [creationAttempt, setCreationAttempt] = useState(0);
  // 显式「新建」票据：>0 时跳过续接/列表，直接走创建（用户意图已明确）。
  const [createTicket, setCreateTicket] = useState(0);
  const [projectPicker, setProjectPicker] = useState<ProjectPicker | null>(null);
  const projectCreationRef = useRef<{ key: string; promise: ReturnType<typeof createCanvasProject> } | null>(null);
  const projectId = resolvedProject.key === requestKey ? resolvedProject.projectId : null;
  // 协作 P0：viewer 角色并入只读管道（launch.readOnly 全下游生效——连线/建节点/命令）。
  const { role: collabRole } = useCollabRole(projectId);

  // 续接/挑选/新建共用的"进入项目"动作：projectId 写进 URL，刷新/分享后仍是同一项目。
  // fresh：本项目刚由本页创建——工作区行由首次 PUT 惰性创建，首屏不必发注定 404 的 GET。
  const openProject = useCallback((nextProjectId: string, fresh = false) => {
    const url = new URL(window.location.href);
    url.searchParams.set("projectId", nextProjectId);
    // 新建意图已兑现：去掉 ?new=，刷新/分享后仍是同一项目，不会再建一个。
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    setResolvedProject({ key: requestKey, projectId: nextProjectId, fresh });
  }, [requestKey]);

  // G3：项目画布成功解析后记录续接锚点，下次裸 /canvas 直达最近项目。
  // localFixture 是压测内存夹具，projectId 非真实项目——不写锚点。
  useEffect(() => {
    if (projectId && !launch.localFixture) writeLastProjectId(projectId);
  }, [projectId, launch.localFixture]);

  useEffect(() => {
    if (launch.projectId) {
      if (projectId !== launch.projectId) setResolvedProject({ key: requestKey, projectId: launch.projectId, fresh: false });
      setProjectCreationError(false);
      setProjectPicker(null);
      return;
    }

    // 本请求上下文已解析出项目（新建/挑选/续接后）→ 重跑不再重复解析/创建。
    if (projectId) return;

    let cancelled = false;
    setProjectCreationError(false);
    setProjectPicker(null);
    const createProject = async () => {
      const pending = projectCreationRef.current?.key === requestKey
        ? projectCreationRef.current.promise
        : createCanvasProject(canvasProjectTitle(launch.prompt));
      projectCreationRef.current = { key: requestKey, promise: pending };
      const project = await pending;
      if (!cancelled) openProject(project.projectId, true);
    };

    // 裸 /canvas 续接：lastProjectId 探测存活 → 直达；404 → 清锚点继续；
    // 无可用锚点 → 拉最近项目列表交用户挑选；列表为空才自动新建。
    const resumeOrPick = async () => {
      const lastId = readLastProjectId();
      if (lastId) {
        try {
          await loadWorkspaceRevision(lastId);
          if (!cancelled) openProject(lastId);
          return;
        } catch (error) {
          if ((error as AuthError | undefined)?.status === 404) forgetLastProjectId();
        }
      }
      let projects: RecentProject[];
      try {
        projects = (await fetchPortalOverview()).recentProjects;
      } catch {
        if (!cancelled) setProjectPicker({ key: requestKey, state: "error", projects: [] });
        return;
      }
      if (cancelled) return;
      if (projects.length > 0) {
        setProjectPicker({ key: requestKey, state: "ready", projects });
        return;
      }
      await createProject();
    };

    void (createTicket > 0 || launch.forceNew ? createProject() : resumeOrPick()).catch(() => {
      if (cancelled) return;
      projectCreationRef.current = null;
      setProjectCreationError(true);
    });

    return () => {
      cancelled = true;
    };
  }, [creationAttempt, createTicket, launch.forceNew, launch.projectId, launch.prompt, requestKey, openProject, projectId]);

  if (!projectId) {
    const picker = projectPicker?.key === requestKey ? projectPicker : null;
    const requestNewCanvas = () => setCreateTicket((value) => value + 1);
    return (
      <main className="grid min-h-screen place-items-center bg-surface-app px-5 text-ink">
        {picker?.state === "error" ? (
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            <p className="text-sm font-bold">最近项目列表暂不可用。</p>
            <div className="flex items-center gap-2">
              <button type="button" className="h-9 rounded-md border border-line px-4 text-sm font-bold text-ink-soft transition hover:bg-surface-hover" onClick={() => setCreationAttempt((value) => value + 1)}>重试</button>
              <button type="button" className="h-9 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:opacity-90" onClick={requestNewCanvas}>新建画布</button>
            </div>
          </div>
        ) : picker ? (
          <div className="mx-auto w-full max-w-6xl py-10">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-bold">继续创作</h1>
                <p className="mt-1 text-xs text-ink-muted">打开最近项目继续，或新建一张空白画布。</p>
              </div>
              <button type="button" className="h-9 shrink-0 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:opacity-90" onClick={requestNewCanvas}>新建画布</button>
            </div>
            <div className="[&>section]:mt-6">
              <WorkspaceProjectShelf authenticated state="ready" projects={picker.projects} onOpenProject={(project) => openProject(project.id)} onCreateCanvas={requestNewCanvas} />
            </div>
          </div>
        ) : (
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            {projectCreationError ? (
              <>
                <p className="text-sm font-bold">项目创建失败，画布尚未开始保存。</p>
                <button type="button" className="h-9 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:opacity-90" onClick={() => setCreationAttempt((value) => value + 1)}>重试</button>
              </>
            ) : (
              <>
                <div className="size-8 animate-spin rounded-full border-2 border-line border-t-ink-soft" />
                <p className="text-sm font-bold">正在进入画布...</p>
              </>
            )}
          </div>
        )}
      </main>
    );
  }

  return <CanvasWorkspace key={projectId} launch={{ ...launch, projectId, freshProject: resolvedProject.key === requestKey && resolvedProject.fresh, readOnly: launch.readOnly || collabRole === "viewer" }} />;
}
