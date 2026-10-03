"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { createEmptyWorkflow, loadWorkflow, migrateWorkflowCanvasLayout, saveWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook, loadWorldbook, saveWorldbook, type WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { isWorkspaceConflict, isWorkspaceMissing, loadProjectWorkspace, loadWorkspaceRevision, saveProjectWorkspace } from "@/lib/zhiying/project-workspace-api";
import { applyWorkspaceOps, cloneWorkspaceSnapshot, type WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { prepareWorkflowMediaForDisplay, rehydrateWorkflowMedia, sanitizeWorkflowMediaForPersist } from "@/lib/zhiying/canvas-media-persist";
import { isWorkspaceTransportError, workspaceFingerprintOf, type PersistenceState } from "../canvas/canvas-types";

type Args = {
  launch: CanvasLaunchParams;
  seedWorkflow: WorkflowDocument;
  seedWorldbook: WorldbookDocument;
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>;
  setBanner: (value: string) => void;
  onLocalWorkspaceLoaded: (workflow: WorkflowDocument, worldbook: WorldbookDocument, snapshots: WorkspaceSnapshot[]) => void;
  cancelCanvasAnimation: (commitState?: boolean) => void;
  /** 协作 P1：WS 房间是权威写者时停用 PUT 通道（断线回落由 false 恢复）。 */
  collabActive?: boolean;
};

/** 「他人正在编辑」探测间隔：P0 无实时通道，轻量轮询版本号。 */
const REMOTE_EDIT_POLL_INTERVAL_MS = 15_000;

export function useWorkspacePersistence({
  launch, seedWorkflow, seedWorldbook, workflow, worldbook,
  setWorkflow, setWorldbook, setBanner, onLocalWorkspaceLoaded, cancelCanvasAnimation, collabActive,
}: Args) {
  // 协作 P0：viewer（或 URL readonly）不回写远端——只读会话不该产生 PUT。
  // 协作 P1：WS 活跃时房间是权威写者，PUT 停用（revision 语义由 flush 接管）。
  // 本地夹具模式（/canvas-perf）：项目在后端不存在，远端/本地持久化整体短路。
  const localOnly = Boolean(launch.localFixture);
  const remoteWriteBlocked = launch.readOnly === true || collabActive === true || localOnly;
  const [persistenceState, setPersistenceState] = useState<PersistenceState>("loading");
  const [remoteWorkspaceRevision, setRemoteWorkspaceRevision] = useState<number | null>(null);
  const [workspaceConflict, setWorkspaceConflict] = useState(false);
  const workflowRef = useRef(seedWorkflow);
  const worldbookRef = useRef(seedWorldbook);
  const workflowLoadedRef = useRef(false);
  const remoteWorkspaceRef = useRef<{ projectId: string; revision: number } | null>(null);
  const remoteSavedFingerprintRef = useRef<string | null>(null);
  const workspaceConflictRef = useRef(false);
  const remoteSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const remoteSaveTimerRef = useRef<number | null>(null);
  // 加载窗口基线：挂载 effect 装配本地文档后，首个提交的文档指纹。异步远端 GET /
  // 本地媒体重签返回时，指纹不再相等即说明加载期间已有编辑，不能静默覆盖。
  const loadBaselineFingerprintRef = useRef<string | null>(null);
  const loadBaselinePendingRef = useRef(false);

  workflowRef.current = workflow;
  worldbookRef.current = worldbook;
  if (loadBaselinePendingRef.current) {
    loadBaselinePendingRef.current = false;
    loadBaselineFingerprintRef.current = workspaceFingerprintOf(workflow, worldbook);
  }

  function updateConflict(value: boolean) {
    workspaceConflictRef.current = value;
    setWorkspaceConflict(value);
  }

  useEffect(() => {
    let cancelled = false;
    setPersistenceState("loading");
    workflowLoadedRef.current = false;
    remoteWorkspaceRef.current = null;
    remoteSavedFingerprintRef.current = null;
    updateConflict(false);
    if (remoteSaveTimerRef.current) window.clearTimeout(remoteSaveTimerRef.current);

    // 本地夹具模式：文档已在内存，直接装配——远端 GET/PUT 对不存在的项目只会
    // 拖住「项目加载中」占位；localStorage 读写也不必要（千节点 JSON ~1.7MB 有配额风险）。
    const fixture = launch.localFixture;
    if (fixture) {
      onLocalWorkspaceLoaded(fixture, seedWorldbook, []);
      workflowLoadedRef.current = true;
      setPersistenceState("offline");
      return () => { cancelled = true; cancelCanvasAnimation(false); };
    }

    let storedWorkflow: WorkflowDocument | null = null;
    let loadError = false;
    try { storedWorkflow = loadWorkflow(window.localStorage, seedWorkflow.projectId); } catch { loadError = true; }
    let nextWorldbook = seedWorldbook;
    try { if (storedWorkflow) nextWorldbook = loadWorldbook(window.localStorage, seedWorldbook); } catch { nextWorldbook = seedWorldbook; }

    const shouldApplyOpening = launch.hasPrompt && !storedWorkflow && !loadError;
    let nextWorkflow = storedWorkflow ?? (shouldApplyOpening ? createEmptyWorkflow() : seedWorkflow);
    let snapshots: WorkspaceSnapshot[] = [];
    if (shouldApplyOpening) {
      const empty = { ...createEmptyWorkflow(), projectId: seedWorkflow.projectId, title: seedWorkflow.title, prompt: "" };
      const before: WorkspaceSnapshot = { workflow: empty, worldbook: { ...createDefaultWorldbook(seedWorkflow.projectId), tone: "", style: "", hardRules: [], entries: [] } };
      const applied = applyWorkspaceOps(before, [{ kind: "replace-workspace", workflow: seedWorkflow, worldbook: seedWorldbook }]);
      nextWorkflow = applied.workflow;
      nextWorldbook = applied.worldbook;
      snapshots = [cloneWorkspaceSnapshot(before)];
    }

    if (!storedWorkflow && !loadError) {
      try { saveWorkflow(window.localStorage, nextWorkflow); saveWorldbook(window.localStorage, nextWorldbook); } catch { setPersistenceState("error"); }
    }
    const localSanitized = prepareWorkflowMediaForDisplay(nextWorkflow);
    onLocalWorkspaceLoaded(localSanitized, nextWorldbook, snapshots);
    workflowLoadedRef.current = true;
    loadBaselineFingerprintRef.current = workspaceFingerprintOf(localSanitized, nextWorldbook);
    loadBaselinePendingRef.current = true;
    // MED-01: local first paint may still have stale signed URLs; rehydrate in background.
    void rehydrateWorkflowMedia(localSanitized).then((hydrated) => {
      if (cancelled || hydrated === localSanitized) return;
      if (workflowRef.current.projectId !== hydrated.projectId) return;
      if (workspaceFingerprintOf(workflowRef.current, worldbookRef.current) !== loadBaselineFingerprintRef.current) return;
      setWorkflow(hydrated);
    });

    void (async () => {
      try {
        const remote = await loadProjectWorkspace(nextWorkflow.projectId);
        if (cancelled) return;
        const remoteWorkflow = migrateWorkflowCanvasLayout(remote.workflow);
        const hydratedRemote = await rehydrateWorkflowMedia(remoteWorkflow);
        if (cancelled) return;
        remoteWorkspaceRef.current = { projectId: remote.projectId, revision: remote.revision };
        remoteSavedFingerprintRef.current = workspaceFingerprintOf(hydratedRemote, remote.worldbook);
        setRemoteWorkspaceRevision(remote.revision);
        if (workspaceFingerprintOf(workflowRef.current, worldbookRef.current) !== loadBaselineFingerprintRef.current) {
          // 加载窗口内的编辑不能被远端文档静默覆盖；走既有冲突选择（加载远端 / 保留并覆盖）。
          updateConflict(true); setPersistenceState("conflict");
          setBanner("远端工作区版本已返回，但加载期间已有本地编辑；请选择加载远端版本或保留当前编辑覆盖远端。");
          return;
        }
        updateConflict(false); setWorkflow(hydratedRemote); setWorldbook(remote.worldbook); setPersistenceState("saved");
        try { saveWorkflow(window.localStorage, sanitizeWorkflowMediaForPersist(hydratedRemote)); saveWorldbook(window.localStorage, remote.worldbook); } catch { setBanner("远端工作区已加载，但本地恢复副本保存失败。"); }
      } catch (error) {
        if (cancelled) return;
        if (isWorkspaceMissing(error)) { remoteWorkspaceRef.current = { projectId: nextWorkflow.projectId, revision: 0 }; setRemoteWorkspaceRevision(0); updateConflict(false); setPersistenceState("saving"); return; }
        if ((error as { code?: string }).code === "project_not_found") { setPersistenceState("unavailable"); return; }
        setPersistenceState(loadError || !isWorkspaceTransportError(error) ? "error" : "offline");
      }
    })();
    return () => { cancelled = true; cancelCanvasAnimation(false); };
  }, [seedWorkflow, seedWorldbook, launch.hasPrompt, launch.localFixture]);

  useEffect(() => {
    if (localOnly || !workflowLoadedRef.current) return;
    // 千节点性能（P1-5）：WS 活跃时远端 op_log 已持久化，本地副本只是断线兜底——
    // 防抖 180ms→2s，避免高频 op 每 180ms 全量序列化卡死主线程
    const delay = collabActive ? 2000 : 180;
    const timer = window.setTimeout(() => {
      try {
        saveWorkflow(window.localStorage, sanitizeWorkflowMediaForPersist(workflowRef.current));
        saveWorldbook(window.localStorage, worldbookRef.current);
      } catch { setPersistenceState("error"); setBanner("本地恢复副本保存失败，当前内容仍保留在页面中。"); }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [localOnly, workflow, worldbook, collabActive]);

  useEffect(() => {
    if (remoteWriteBlocked || !workflowLoadedRef.current || remoteWorkspaceRevision === null || workspaceConflict) return;
    const remote = remoteWorkspaceRef.current;
    if (!remote || remote.projectId !== workflow.projectId) return;
    if (remoteSaveTimerRef.current) window.clearTimeout(remoteSaveTimerRef.current);
    remoteSaveTimerRef.current = window.setTimeout(() => {
      remoteSaveTimerRef.current = null;
      remoteSaveQueueRef.current = remoteSaveQueueRef.current.catch(() => undefined).then(async () => {
        if (workspaceConflictRef.current) return;
        const activeWorkflow = sanitizeWorkflowMediaForPersist(workflowRef.current);
        const activeWorldbook = worldbookRef.current;
        const fingerprint = workspaceFingerprintOf(activeWorkflow, activeWorldbook);
        const activeRemote = remoteWorkspaceRef.current;
        if (!activeRemote || activeRemote.projectId !== activeWorkflow.projectId || remoteSavedFingerprintRef.current === fingerprint) return;
        setPersistenceState("saving");
        try {
          const saved = await saveProjectWorkspace(activeRemote.projectId, activeRemote.revision, activeWorkflow, activeWorldbook);
          const current = remoteWorkspaceRef.current;
          if (!current || current.projectId !== saved.projectId) return;
          current.revision = saved.revision; remoteSavedFingerprintRef.current = fingerprint; setRemoteWorkspaceRevision(saved.revision); setPersistenceState(workspaceFingerprintOf(workflowRef.current, worldbookRef.current) === fingerprint ? "saved" : "saving");
        } catch (error) {
          if (isWorkspaceConflict(error)) { updateConflict(true); setPersistenceState("conflict"); setBanner("远端工作区已有新版本，请选择加载远端版本或保留当前编辑覆盖远端。"); return; }
          setPersistenceState(isWorkspaceTransportError(error) ? "offline" : "error");
        }
      });
    }, 450);
    return () => { if (remoteSaveTimerRef.current) { window.clearTimeout(remoteSaveTimerRef.current); remoteSaveTimerRef.current = null; } };
  }, [workflow, worldbook, remoteWorkspaceRevision, workspaceConflict]);

  async function resolveWorkspaceConflict(mode: "reload" | "overwrite") {
    const projectId = workflow.projectId; const draftWorkflow = workflow; const draftWorldbook = worldbook; setPersistenceState("resolving");
    try {
      let remote: Awaited<ReturnType<typeof loadProjectWorkspace>> | null = null;
      try { remote = await loadProjectWorkspace(projectId); } catch (error) { if (!isWorkspaceMissing(error)) throw error; }
      if (workflowRef.current.projectId !== projectId) return;
      if (mode === "reload") {
        if (!remote) { remoteWorkspaceRef.current = { projectId, revision: 0 }; remoteSavedFingerprintRef.current = null; setRemoteWorkspaceRevision(0); updateConflict(false); setPersistenceState("saving"); return; }
        const remoteWorkflow = await rehydrateWorkflowMedia(migrateWorkflowCanvasLayout(remote.workflow));
        remoteWorkspaceRef.current = { projectId: remote.projectId, revision: remote.revision }; remoteSavedFingerprintRef.current = workspaceFingerprintOf(remoteWorkflow, remote.worldbook);
        setRemoteWorkspaceRevision(remote.revision); setWorkflow(remoteWorkflow); setWorldbook(remote.worldbook); updateConflict(false); setPersistenceState("saved"); setBanner("已加载远端工作区版本。"); return;
      }
      const saved = await saveProjectWorkspace(projectId, remote?.revision ?? 0, sanitizeWorkflowMediaForPersist(draftWorkflow), draftWorldbook);
      if (workflowRef.current.projectId !== projectId) return;
      const savedFingerprint = workspaceFingerprintOf(draftWorkflow, draftWorldbook);
      remoteWorkspaceRef.current = { projectId: saved.projectId, revision: saved.revision }; remoteSavedFingerprintRef.current = savedFingerprint; setRemoteWorkspaceRevision(saved.revision); updateConflict(false); setPersistenceState(workspaceFingerprintOf(workflowRef.current, worldbookRef.current) === savedFingerprint ? "saved" : "saving"); setBanner("已用当前编辑覆盖远端工作区版本。");
    } catch (error) { if (isWorkspaceConflict(error)) { updateConflict(true); setPersistenceState("conflict"); return; } setPersistenceState(isWorkspaceTransportError(error) ? "offline" : "error"); }
  }

  // 协作 P0：轻量轮询远端版本号——队友保存推进 revision 且非自己已知基线时提示。
  // 只提示不自动加载（自己的下一次保存会走 409 冲突流程，语义正确）。
  useEffect(() => {
    if (remoteWriteBlocked) return;
    const projectId = workflow.projectId;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void loadWorkspaceRevision(projectId)
        .then(({ revision, updatedByName }) => {
          const remote = remoteWorkspaceRef.current;
          if (!remote || remote.projectId !== projectId) return;
          if (revision > remote.revision) {
            remote.revision = revision;
            setRemoteWorkspaceRevision(revision);
            const who = updatedByName ?? "其他成员";
            setBanner(`${who} 刚刚保存了新的画布版本；你继续编辑后保存会提示版本冲突，可先刷新加载最新。`);
          }
        })
        .catch(() => undefined);
    }, REMOTE_EDIT_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [workflow.projectId, remoteWriteBlocked, setBanner]);

  return { workflowRef, workflowLoadedRef, persistenceState, remoteWorkspaceRevision, workspaceConflict, resolveWorkspaceConflict };
}
