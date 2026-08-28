"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { getAccessToken } from "@/lib/auth/auth-client";
import { migrateWorkflowCanvasLayout } from "@/lib/zhiying/workflow-model";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { applyCollabOps, type CollabOp } from "@/lib/zhiying/collab/collab-ops";
import { CollabClient, type CollabInbound } from "@/lib/zhiying/collab/collab-client";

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
  const stateRef = useRef({ workflow, worldbook });
  stateRef.current = { workflow, worldbook };
  const clientRef = useRef<CollabClient | null>(null);

  /** 本地 op：乐观 apply + WS 发送（WS 未连时不发——PUT 通道兜底持久化）。 */
  const dispatch = useCallback((ops: readonly CollabOp[]) => {
    if (!ops.length) return;
    const current = stateRef.current;
    const next = applyCollabOps(current, ops);
    setWorkflow(() => next.workflow);
    setWorldbook(() => next.worldbook);
    clientRef.current?.sendOps(ops);
  }, [setWorkflow, setWorldbook]);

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
          if (message.actorId === user.userId) return; // 自己的回声（广播含发送者）
          const current = stateRef.current;
          const next = applyCollabOps(current, message.ops);
          setWorkflow(() => next.workflow);
          setWorldbook(() => next.worldbook);
        }
      },
    });
    clientRef.current = client;
    client.connect();
    return () => {
      disposed = true;
      client.close();
      clientRef.current = null;
      setCollabActive(false);
    };
  }, [projectId, user?.userId, setWorkflow, setWorldbook]);

  return useMemo(() => ({ dispatch, collabActive }), [dispatch, collabActive]);
}
