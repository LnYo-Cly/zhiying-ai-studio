"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { getAccessToken } from "@/lib/auth/auth-client";
import { migrateWorkflowCanvasLayout } from "@/lib/zhiying/workflow-model";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { applyCollabOps, type CollabOp } from "@/lib/zhiying/collab/collab-ops";
import { diffWorkflowToOps, diffWorldbookToOps } from "@/lib/zhiying/collab/workflow-diff";
import { CollabClient, type CollabInbound } from "@/lib/zhiying/collab/collab-client";
import { evictStale, presenceColor, type RemotePresence } from "@/lib/zhiying/collab/presence-store";

/**
 * 协作同步（P1-3）：本地 dispatch（乐观 apply + WS 发送）与远端 ops 应用。
 * 连接失败/握手被拒（viewer、灰度关闭）静默回落 PUT 通道——collabActive=false。
 * TODO(P1-3 批 4)：snapshot 到达前的本地编辑进 pending 队列，flush 到最新基线。
 */
export function useCollabSync({ projectId, workflow, worldbook, setWorkflow, setWorldbook }: {
  projectId: string;
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  setWorkflow: (updater: (current: WorkflowDocument) => WorkflowDocument) => void;
  setWorldbook: (updater: (current: WorldbookDocument) => WorldbookDocument) => void;
}) {
  const user = useOptionalAuthUser();
  const [collabActive, setCollabActive] = useState(false);
  const [remotePresences, setRemotePresences] = useState<Map<string, RemotePresence>>(new Map());
  const stateRef = useRef({ workflow, worldbook });
  stateRef.current = { workflow, worldbook };
  const clientRef = useRef<CollabClient | null>(null);
  const presenceThrottleRef = useRef(0);
  const pendingOpsRef = useRef<CollabOp[]>([]);
  const lastBringRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);
  const myTabIdRef = useRef(`t_${Math.random().toString(36).slice(2, 10)}`);

  /** presence 发送（100ms trailing 节流；awareness 心跳语义——15s 重播由调用方的周期发送覆盖）。 */
  const sendPresence = useCallback((state: { cursor: { x: number; y: number } | null; selectedNodeIds: string[]; camera?: { x: number; y: number; zoom: number } | null; bring?: number }) => {
    const client = clientRef.current;
    if (!client) return;
    const now = Date.now();
    if (now - presenceThrottleRef.current < 100) return;
    presenceThrottleRef.current = now;
    client.sendPresence({
      tabId: myTabIdRef.current,
      name: user?.displayName || user?.email || "协作者",
      ...state,
    });
  }, [user?.displayName, user?.email]);

  /** 30s 超时清理（evictStale 有删除才重渲）。 */
  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemotePresences((current) => {
        const next = new Map(current);
        return evictStale(next) ? next : current;
      });
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);

  /** 本地 op：乐观 apply + WS 发送（WS 未连时不发——PUT 通道兜底持久化）。 */
  const dispatch = useCallback((ops: readonly CollabOp[]) => {
    if (!ops.length) return;
    const current = stateRef.current;
    const next = applyCollabOps(current, ops);
    stateRef.current = next;
    setWorkflow(() => next.workflow);
    setWorldbook(() => next.worldbook);
    clientRef.current?.sendOps(ops);
  }, [setWorkflow, setWorldbook]);

  /**
   * diff 桥（P1-3 批 2）：函数式更新 → 结构 diff → ops 广播。
   * 本地状态直接采用 updater 结果（真值），远端靠等价 ops 收敛——updatedAt 等
   * 跳过字段造成的偏差不影响展示。协作未激活时退化为普通 setWorkflow。
   */
  const setWorkflowSynced = useCallback((valueOrUpdater: import("react").SetStateAction<WorkflowDocument>) => {
    const before = stateRef.current.workflow;
    const after = typeof valueOrUpdater === "function" ? valueOrUpdater(before) : valueOrUpdater;
    stateRef.current = { ...stateRef.current, workflow: after };
    setWorkflow(() => after);
    const ops = diffWorkflowToOps(before, after);
    if (ops.length) clientRef.current?.sendOps(ops);
  }, [setWorkflow]);

  const setWorldbookSynced = useCallback((valueOrUpdater: import("react").SetStateAction<WorldbookDocument>) => {
    const before = stateRef.current.worldbook;
    const after = typeof valueOrUpdater === "function" ? valueOrUpdater(before) : valueOrUpdater;
    stateRef.current = { ...stateRef.current, worldbook: after };
    setWorldbook(() => after);
    const ops = diffWorldbookToOps(before, after);
    if (ops.length) clientRef.current?.sendOps(ops);
  }, [setWorldbook]);

  useEffect(() => {
    if (!projectId || !user?.userId) return;
    let disposed = false;
    const token = getAccessToken();
    if (!token) return;
    // WS 直连后端（Next route handler 无法代理 WebSocket upgrade）；生产经 NEXT_PUBLIC 变量指向。
    const backendWsBase = process.env.NEXT_PUBLIC_ZHIYING_WS_URL ?? "ws://127.0.0.1:8080";
    const client = new CollabClient(`${backendWsBase}/ws/v1/projects/${encodeURIComponent(projectId)}/canvas?token=${encodeURIComponent(token)}`, {
      onOpen: () => setCollabActive(true),
      onClosed: () => setCollabActive(false),
      onMessage: (message: CollabInbound) => {
        if (disposed) return;
        if (message.type === "snapshot") {
          const remoteWorkflow = message.workflow as WorkflowDocument | null;
          if (remoteWorkflow && remoteWorkflow.projectId === projectId) {
            setWorkflow(() => migrateWorkflowCanvasLayout(remoteWorkflow));
            setWorldbook(() => message.worldbook as WorldbookDocument);
          }
          return;
        }
        if (message.type === "ops") {
          // 服务端已按连接排除发送者（CollabRoom#handleOps 用 broadcastExcept，与 presence 同规则），
          // 所以这里收到的 ops 必然来自别的连接——可能是同一用户的另一个标签页/设备，必须应用。
          // 曾按 actorId 过滤「自己的回声」，那会连同账号的其它标签页一起丢掉（多标签页不同步）。
          // 千节点性能（P1-5）：远端 op 合帧——50ms 窗口内多条消息一次 apply，
          // 避免高频 op 每条触发整条 hooks 链重算
          pendingOpsRef.current.push(...message.ops);
          if (flushTimerRef.current === null) {
            flushTimerRef.current = window.setTimeout(() => {
              flushTimerRef.current = null;
              const batch = pendingOpsRef.current;
              pendingOpsRef.current = [];
              if (!batch.length) return;
              const next = applyCollabOps(stateRef.current, batch);
              setWorkflow(() => next.workflow);
              setWorldbook(() => next.worldbook);
            }, 50);
          }
          return;
        }
        if (message.type === "gen-done") {
          // 生成终态（P1-5 Finalizer 回写）：poller 监听后即时拉终态，停轮询
          window.dispatchEvent(new CustomEvent("zhiying:collab-gen-done", { detail: { submissionId: message.submissionId, status: message.status } }));
          return;
        }
        // presence 同样已由服务端按连接排除发送者，因此不再按 actorId 过滤——
        // 否则同账号的其它标签页在线状态不会互显。
        if (message.type === "presence") {
          const state = message.state as { tabId?: string; name?: string; cursor?: { x: number; y: number } | null; camera?: { x: number; y: number; zoom: number } | null; bring?: number; selectedNodeIds?: string[] };
          const tabId = state?.tabId;
          if (!tabId) return;
          // bring-everyone-to-me：一次性令牌（时间戳去重）→ 全员跟随发起者
          if (state.bring && state.bring > lastBringRef.current) {
            lastBringRef.current = state.bring;
            window.dispatchEvent(new CustomEvent("zhiying:collab-bring", { detail: { actorId: message.actorId, name: state.name } }));
          }
          setRemotePresences((current) => {
            const next = new Map(current);
            next.set(tabId, {
              actorId: message.actorId,
              tabId,
              name: state.name ?? "协作者",
              color: presenceColor(message.actorId),
              cursor: state.cursor ?? null,
              camera: state.camera ?? null,
              selectedNodeIds: state.selectedNodeIds ?? [],
              lastSeen: Date.now(),
            });
            return next;
          });
        }
      },
    });
    clientRef.current = client;
    client.connect();
    return () => {
      disposed = true;
      if (flushTimerRef.current !== null) { window.clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
      pendingOpsRef.current = [];
      client.close();
      clientRef.current = null;
      setCollabActive(false);
    };
  }, [projectId, user?.userId, setWorkflow, setWorldbook]);

  return useMemo(
    () => ({ dispatch, setWorkflowSynced, setWorldbookSynced, collabActive, remotePresences, sendPresence }),
    [dispatch, setWorkflowSynced, setWorldbookSynced, collabActive, remotePresences, sendPresence],
  );
}
