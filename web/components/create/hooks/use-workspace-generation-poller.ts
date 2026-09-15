"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { cancelComposerSubmission, getComposerSubmission } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission, ComposerModality } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

const ACTIVE = new Set(["queued", "running"]);

function submissionIdOf(node: WorkflowNode): string | null {
  const c = node.content;
  if (!c) return null;
  if ("submissionId" in c && typeof c.submissionId === "string" && c.submissionId) return c.submissionId;
  return null;
}

function promptOf(node: WorkflowNode): string {
  const c = node.content;
  if (!c) return "";
  if (c.kind === "image" || c.kind === "video") return c.prompt ?? "";
  if (c.kind === "audio") return c.text ?? "";
  return "";
}

function modalityOf(node: WorkflowNode): ComposerModality {
  return node.kind === "image" || node.kind === "video" || node.kind === "audio" ? node.kind : "text";
}

type Args = {
  workflow: WorkflowDocument;
  setBanner: (value: string) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
  retryComposerSubmission?: (nodeId: WorkflowNodeId, imageIndex?: number) => void;
};

/**
 * GEN-01: poller 宿主在 workspace，不依赖 NodeLocalComposer 挂载。
 * Composer 在 queued 后关闭时，节点 status=generating + content.submissionId 仍会被轮询。
 */
export function useWorkspaceGenerationPoller({ workflow, setBanner, setComposerNodeId, setSelectedNodeId, applyComposerSubmission, retryComposerSubmission }: Args) {
  const applyRef = useRef(applyComposerSubmission);
  applyRef.current = applyComposerSubmission;
  const retryRef = useRef(retryComposerSubmission);
  retryRef.current = retryComposerSubmission;
  const timersRef = useRef(new Map<string, number>());
  const inflightRef = useRef(new Set<string>());
  const failuresRef = useRef(new Map<string, number>());

  useEffect(() => {
    const wanted = new Map<string, { nodeId: WorkflowNodeId; prompt: string; modality: ComposerModality }>();
    for (const node of workflow.nodes) {
      if (node.status !== "generating") continue;
      const submissionId = submissionIdOf(node);
      if (!submissionId) continue;
      wanted.set(submissionId, { nodeId: node.id, prompt: promptOf(node), modality: modalityOf(node) });
    }

    // stop polls no longer needed
    for (const [submissionId, timer] of timersRef.current) {
      if (wanted.has(submissionId)) continue;
      window.clearTimeout(timer);
      timersRef.current.delete(submissionId);
      inflightRef.current.delete(submissionId);
      failuresRef.current.delete(submissionId);
    }

    const schedule = (submissionId: string, delay: number) => {
      const prev = timersRef.current.get(submissionId);
      if (prev !== undefined) window.clearTimeout(prev);
      const timer = window.setTimeout(() => {
        void poll(submissionId);
      }, delay);
      timersRef.current.set(submissionId, timer);
    };

    const poll = async (submissionId: string) => {
      const meta = wanted.get(submissionId);
      if (!meta || inflightRef.current.has(submissionId)) return;
      inflightRef.current.add(submissionId);
      try {
        const next = await getComposerSubmission(submissionId);
        failuresRef.current.delete(submissionId);
        applyRef.current(meta.nodeId, next, meta.prompt);
        if (ACTIVE.has(next.status)) schedule(submissionId, 900);
        else {
          timersRef.current.delete(submissionId);
        }
      } catch {
        const failures = (failuresRef.current.get(submissionId) ?? 0) + 1;
        failuresRef.current.set(submissionId, failures);
        if (!wanted.has(submissionId)) return;
        if (failures >= 5) {
          timersRef.current.delete(submissionId);
          failuresRef.current.delete(submissionId);
          applyRef.current(meta.nodeId, {
            submissionId,
            status: "failed",
            modality: meta.modality,
            reservedCredits: 0,
            error: { code: "submission_poll_failed", message: "生成任务已失效（结果丢失）" },
          }, meta.prompt);
          return;
        }
        schedule(submissionId, 2000);
      } finally {
        inflightRef.current.delete(submissionId);
      }
    };

    for (const submissionId of wanted.keys()) {
      if (!timersRef.current.has(submissionId)) schedule(submissionId, 200);
    }
  }, [workflow.nodes]);

  useEffect(() => {
    const onCancel = (event: Event) => {
      const nodeId = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId as WorkflowNodeId | undefined;
      if (!nodeId) return;
      const node = workflow.nodes.find((item) => item.id === nodeId);
      const submissionId = node ? submissionIdOf(node) : null;
      if (!submissionId) {
        setBanner("当前生成任务无法取消（缺少 submissionId）。");
        return;
      }
      void cancelComposerSubmission(submissionId)
        .then((next) => {
          applyRef.current(nodeId, next, node ? promptOf(node) : "");
          setBanner("已取消生成。");
        })
        .catch((error) => {
          setBanner(error instanceof Error ? error.message : "取消失败");
        });
    };
    const onRetry = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string; mode?: "direct" | "edit" }>).detail;
      const nodeId = detail?.nodeId as WorkflowNodeId | undefined;
      if (!nodeId) return;
      if (detail?.mode === "direct") {
        retryRef.current?.(nodeId);
        return;
      }
      // Composer 挂在 selectedNode 上：只设 composerNodeId 而该节点不是当前单选时面板不出现。
      setSelectedNodeId(nodeId);
      setComposerNodeId(nodeId);
      setBanner("已重新打开生成面板，可修改后再次发送。");
    };
    const onRetryImage = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string; index?: number }>).detail;
      const index = detail?.index;
      if (!detail?.nodeId || typeof index !== "number" || !Number.isInteger(index) || index < 0) return;
      retryRef.current?.(detail.nodeId as WorkflowNodeId, index);
    };
    // 生成终态事件（P1-5 Finalizer 回写）：即时拉终态替代下一轮 900ms 轮询
    const onGenDone = (event: Event) => {
      const detail = (event as CustomEvent<{ submissionId?: string }>).detail;
      if (!detail?.submissionId) return;
      const node = workflow.nodes.find((item) => submissionIdOf(item) === detail.submissionId);
      if (!node) return;
      void getComposerSubmission(detail.submissionId)
        .then((next) => { applyRef.current(node.id, next, promptOf(node)); })
        .catch(() => undefined); // 失败回落常规轮询
    };
    window.addEventListener("zhiying:collab-gen-done", onGenDone);
    window.addEventListener("zhiying:canvas-cancel-generation", onCancel);
    window.addEventListener("zhiying:canvas-retry-generation", onRetry);
    window.addEventListener("zhiying:canvas-retry-image", onRetryImage);
    return () => {
      window.removeEventListener("zhiying:collab-gen-done", onGenDone);
      window.removeEventListener("zhiying:canvas-cancel-generation", onCancel);
      window.removeEventListener("zhiying:canvas-retry-generation", onRetry);
      window.removeEventListener("zhiying:canvas-retry-image", onRetryImage);
    };
  }, [setBanner, setComposerNodeId, setSelectedNodeId, workflow.nodes]);

  useEffect(() => () => {
    for (const timer of timersRef.current.values()) window.clearTimeout(timer);
    timersRef.current.clear();
    inflightRef.current.clear();
    failuresRef.current.clear();
  }, []);
}
