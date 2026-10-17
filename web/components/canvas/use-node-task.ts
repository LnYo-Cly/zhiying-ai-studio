"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import {
  cancelNodeTask,
  createNodeTaskRequest,
  deliverNodeTaskAnswer,
  deliverNodeTaskApproval,
  getNodeTaskState,
  type NodeTaskHandle,
  type NodeTaskState,
} from "@/lib/zhiying/studio-agent/node-task-client";
import type { AgentRun } from "@/lib/zhiying/studio-agent/types";

/**
 * 节点任务条状态机：一节点一活跃 execution。
 * 句柄寄存器按 projectId:nodeId 存活——composer 关闭/重开后重挂轮询，
 * durable run 本身在后端继续（harness wait/wakeup 语义不动）。
 */

export interface NodeTaskView {
  handle: NodeTaskHandle | null;
  /** null = 空闲；submitting = POST 在途。 */
  status: AgentRun["status"] | null;
  submitting: boolean;
  askUser?: NodeTaskState["askUser"];
  approval?: NodeTaskState["approval"];
  error?: string;
}

export type NodeTaskSubmitFn = (request: import("@/lib/zhiying/studio-agent/node-task-client").NodeTaskRequest) => Promise<NodeTaskHandle>;

const POLL_MS = 1500;
const SUCCESS_LINGER_MS = 2500;
const TERMINAL = new Set<AgentRun["status"]>(["succeeded", "failed", "cancelled"]);

/** 活跃任务句柄寄存器：组件重挂载后继续跟随同一 run。 */
const nodeTaskRegistry = new Map<string, NodeTaskHandle>();
/** 任务最后指令（重试取同一句，新 clientRequestId）。 */
const nodeTaskLastPrompt = new Map<string, string>();

function registryKey(projectId: string | undefined, nodeId: string) {
  return `${projectId ?? "local"}:${nodeId}`;
}

export function useNodeTask(args: {
  projectId?: string;
  node: WorkflowNode;
  submit: NodeTaskSubmitFn;
  onBanner?: (message: string) => void;
}) {
  const { projectId, node, submit, onBanner } = args;
  const key = registryKey(projectId, node.id);
  const [view, setView] = useState<NodeTaskView>(() => {
    const handle = nodeTaskRegistry.get(key) ?? null;
    return { handle, status: handle ? "queued" : null, submitting: false };
  });
  const viewRef = useRef(view);
  viewRef.current = view;
  const lingerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const busy = view.submitting || (view.status !== null && !TERMINAL.has(view.status));

  const submitInstruction = useCallback(async (instruction: string) => {
    const text = instruction.trim();
    if (!text || viewRef.current.submitting) return;
    if (viewRef.current.status && !TERMINAL.has(viewRef.current.status)) {
      onBanner?.("该节点有任务在执行中。");
      return;
    }
    setView((current) => ({ ...current, submitting: true, error: undefined }));
    try {
      const request = createNodeTaskRequest(node.id, node.kind as "smart-clip" | "director", text);
      const handle = await submit(request);
      nodeTaskRegistry.set(key, handle);
      nodeTaskLastPrompt.set(key, text);
      setView({ handle, status: "queued", submitting: false });
    } catch (error) {
      setView((current) => ({ ...current, submitting: false, status: "failed", error: error instanceof Error ? error.message : "任务提交失败" }));
    }
  }, [key, node, onBanner, submit]);

  // 轮询：handle 存在且非终态 → 拉状态；waiting 态附带 pending 载荷（client 内完成）。
  useEffect(() => {
    const handle = view.handle;
    if (!handle || view.submitting) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = async () => {
      try {
        const next = await getNodeTaskState(handle.sessionId, handle.runId);
        if (cancelled) return;
        setView((current) => current.handle?.runId === handle.runId
          ? { ...current, status: next.status, askUser: next.askUser, approval: next.approval, error: next.error }
          : current);
        if (TERMINAL.has(next.status)) {
          nodeTaskRegistry.delete(key);
          if (timer) clearInterval(timer);
          if (next.status === "succeeded") {
            lingerRef.current = setTimeout(() => {
              setView((current) => current.handle?.runId === handle.runId ? { handle: null, status: null, submitting: false } : current);
            }, SUCCESS_LINGER_MS);
          }
        }
      } catch {
        if (!cancelled && timer) clearInterval(timer);
        nodeTaskRegistry.delete(key);
        setView((current) => current.handle?.runId === handle.runId
          ? { ...current, status: "failed", error: "任务状态查询失败" }
          : current);
      }
    };
    void tick();
    timer = setInterval(tick, POLL_MS);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [key, view.handle, view.submitting]);

  useEffect(() => () => { if (lingerRef.current) clearTimeout(lingerRef.current); }, []);

  /** waiting_user：回答 → deliver → 跟踪续跑 run。 */
  const answerAsk = useCallback(async (freeText: string) => {
    const { handle, askUser } = viewRef.current;
    if (!handle || !askUser || !freeText.trim()) return;
    setView((current) => ({ ...current, submitting: true }));
    try {
      const next = await deliverNodeTaskAnswer(askUser.id, freeText.trim());
      nodeTaskRegistry.set(key, next);
      setView((current) => ({ ...current, handle: next, status: "queued", submitting: false, askUser: undefined }));
    } catch (error) {
      setView((current) => ({ ...current, submitting: false, error: error instanceof Error ? error.message : "回答提交失败" }));
    }
  }, [key]);

  /** waiting_approval：批准/拒绝（可带拒绝备注）→ deliver → 跟踪续跑 run。 */
  const decideApproval = useCallback(async (decision: "approve" | "reject", note?: string) => {
    const { handle, approval } = viewRef.current;
    if (!handle || !approval) return;
    setView((current) => ({ ...current, submitting: true }));
    try {
      const next = await deliverNodeTaskApproval(handle.sessionId, approval.waitId, decision, note);
      nodeTaskRegistry.set(key, next);
      setView((current) => ({ ...current, handle: next, status: "queued", submitting: false, approval: undefined }));
    } catch (error) {
      setView((current) => ({ ...current, submitting: false, error: error instanceof Error ? error.message : "审批提交失败" }));
    }
  }, [key]);

  const cancel = useCallback(async () => {
    const handle = viewRef.current.handle;
    if (!handle) return;
    try { await cancelNodeTask(handle.runId); } catch { /* 取消失败也清本地态，run 以服务端为准 */ }
    nodeTaskRegistry.delete(key);
    if (lingerRef.current) clearTimeout(lingerRef.current);
    setView({ handle: null, status: null, submitting: false });
  }, [key]);

  const retry = useCallback(() => {
    const last = nodeTaskLastPrompt.get(key);
    if (!last) return;
    void submitInstruction(last);
  }, [key, submitInstruction]);

  return { view, busy, submitInstruction, answerAsk, decideApproval, cancel, retry };
}
