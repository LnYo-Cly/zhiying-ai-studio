"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { ensureSession, getAccessToken } from "@/lib/auth/auth-client";
import {
  applyRunStreamEvent,
  initialRunStreamState,
  isStreamEndEvent,
  isTerminalRunEvent,
  type RunStreamState,
} from "@/lib/zhiying/studio-agent/run-stream-reducer";
import { subscribeRunEvents, type SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import { textFromParts } from "@/components/agent/agent-panel-types";
import {
  buildDirectorAgentPrompt,
  buildDirectorSceneContext,
  parseDirectorOpsText,
  readDirectorOpsReceipt,
  type DirectorAgentOpIssue,
} from "@/lib/zhiying/director-agent-ops";
import { ENTITLEMENT_DIRECTOR_BOX } from "@/lib/zhiying/entitlements";
import { useEntitlements } from "@/hooks/use-entitlements";

export type DirectorAgentResultPayload = {
  ok: boolean;
  text: string;
  applied: number;
  errors: DirectorAgentOpIssue[];
};

const SNAPSHOT_TIMEOUT_MS = 10_000;
const OPS_APPLY_TIMEOUT_MS = 15_000;
const CHAIN_TIMEOUT_MS = 120_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function abortError() {
  return new DOMException("director-agent request aborted", "AbortError");
}

/**
 * 3D-BOX agent 场景操作链路（director-desk-host 迁出）：
 *   iframe agent-request → project.get 快照 → studio-agent(openSession+sendMessage+SSE)
 *   → parse {"ops":[...]} → ops.apply → agent-result 回执。
 * 一次一条在途链路：新请求取消旧链路；卸载时全部 abort/收线。
 */
export function useDirectorAgent({
  iframeRef,
  workspaceId = "local-canvas",
  title = "3D-BOX 场景操作",
  modelId,
}: {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  workspaceId?: string;
  title?: string;
  modelId?: string;
}) {
  const [agentBusy, setAgentBusy] = useState(false);
  // entitlements-v1：director_box_enabled=false 时 agent-request 触发面直接回执拒绝；未解析不封锁。
  const ent = useEntitlements();
  const directorDenied = ent.resolved && !ent.enabled(ENTITLEMENT_DIRECTOR_BOX);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const sseRef = useRef<SseSubscription | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const pendingRef = useRef(new Map<string, { resolve: (payload: unknown) => void; clear: () => void }>());

  const replyAgentResult = useCallback((payload: DirectorAgentResultPayload) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "storyai:director-desk-agent-result", payload },
      window.location.origin,
    );
  }, [iframeRef]);

  /** extension request → response 的 requestId 关联，超时/abort 都会清掉在途项。 */
  const requestDirectorAction = useCallback((
    action: "project.get" | "ops.apply",
    options: Record<string, unknown> | undefined,
    timeoutMs: number,
    signal: AbortSignal,
  ) => new Promise<unknown>((resolve, reject) => {
    const target = iframeRef.current?.contentWindow;
    if (!target) {
      reject(new Error("3D-BOX iframe 未就绪"));
      return;
    }
    const requestId = `dagent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const onAbort = () => {
      pendingRef.current.get(requestId)?.clear();
      pendingRef.current.delete(requestId);
      reject(abortError());
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      pendingRef.current.delete(requestId);
      reject(new Error(`${action} 请求超时`));
    }, timeoutMs);
    const clear = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    };
    pendingRef.current.set(requestId, { resolve: (payload) => { clear(); resolve(payload); }, clear });
    signal.addEventListener("abort", onAbort, { once: true });
    target.postMessage(
      {
        type: "storyai:director-desk:request",
        payload: { requestId, action, ...(options ? { options } : {}) },
      },
      window.location.origin,
    );
  }), [iframeRef]);

  /** host 的 response 路由：命中在途 requestId 才消化并返回 true。 */
  const handleExtensionResponse = useCallback((payload: unknown): boolean => {
    const requestId = isRecord(payload) && typeof payload.requestId === "string" ? payload.requestId : "";
    const entry = requestId ? pendingRef.current.get(requestId) : undefined;
    if (!entry) return false;
    pendingRef.current.delete(requestId);
    entry.resolve(payload);
    return true;
  }, []);

  const waitAssistantText = useCallback((streamUrl: string, signal: AbortSignal) => new Promise<string>((resolve, reject) => {
    let streamState: RunStreamState = initialRunStreamState;
    const finish = (fn: () => void) => {
      signal.removeEventListener("abort", onAbort);
      sseRef.current = null;
      fn();
    };
    const onAbort = () => {
      sseRef.current?.close();
      sseRef.current = null;
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });

    sseRef.current = subscribeRunEvents({
      url: streamUrl.startsWith("/api/") ? `/api/backend${streamUrl}` : streamUrl,
      getToken: async () => {
        const token = getAccessToken();
        if (token) return token;
        try { await ensureSession(); } catch { /* 离线交给订阅层重连 */ }
        return getAccessToken();
      },
      refreshAuth: async () => { await ensureSession(); },
      onEvent: (event) => {
        streamState = applyRunStreamEvent(streamState, event);
        if (isTerminalRunEvent(event)) {
          if (streamState.runStatus === "succeeded") {
            finish(() => resolve(textFromParts(streamState.parts)));
          } else if (streamState.runStatus === "cancelled") {
            finish(() => reject(abortError()));
          } else {
            finish(() => reject(new Error(streamState.error?.message || "agent 执行失败")));
          }
          return;
        }
        if (isStreamEndEvent(event)) {
          finish(() => reject(new Error("agent 暂停等待用户输入或审批，未产出场景操作")));
        }
      },
      onFailed: (error) => {
        finish(() => reject(new Error(error.message)));
      },
    });
  }), []);

  const handleAgentRequest = useCallback((payload: unknown) => {
    if (!isRecord(payload)) return;
    const text = typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) return;
    if (directorDenied) {
      replyAgentResult({ ok: false, text: "当前套餐未开放 3D-BOX agent，升级套餐后可用。", applied: 0, errors: [] });
      return;
    }
    const selectionContext = isRecord(payload.selectionContext) ? payload.selectionContext : undefined;

    const seq = ++seqRef.current;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const alive = () => seqRef.current === seq && !abort.signal.aborted;
    const reply = (result: DirectorAgentResultPayload) => {
      if (alive()) replyAgentResult(result);
    };
    const chainTimer = window.setTimeout(() => abort.abort(), CHAIN_TIMEOUT_MS);

    setAgentBusy(true);
    void (async () => {
      try {
        const snapshotResponse = await requestDirectorAction("project.get", undefined, SNAPSHOT_TIMEOUT_MS, abort.signal);
        if (!alive()) return;
        const snapshotData = isRecord(snapshotResponse) && snapshotResponse.ok === true ? snapshotResponse.data : null;
        if (!snapshotData) {
          reply({ ok: false, text: "获取 3D-BOX 场景快照失败", applied: 0, errors: [] });
          return;
        }
        const scene = buildDirectorSceneContext(snapshotData);

        if (!sessionIdRef.current) {
          const session = await studioAgentApi.openSession({
            workspaceId,
            title,
            ...(modelId ? { modelId } : {}),
          });
          sessionIdRef.current = session.id;
        }
        const sent = await studioAgentApi.sendMessage(sessionIdRef.current, {
          text: buildDirectorAgentPrompt({ text, selectionContext, scene }),
        });
        if (!alive()) return;

        const replyText = await waitAssistantText(sent.streamUrl, abort.signal);
        if (!alive()) return;

        const parsed = parseDirectorOpsText(replyText);
        if (!parsed.ok) {
          reply({ ok: false, text: parsed.error, applied: 0, errors: [] });
          return;
        }
        if (parsed.ops.length === 0) {
          reply({ ok: true, text: "无需场景操作", applied: 0, errors: [] });
          return;
        }

        const applyPayload = await requestDirectorAction("ops.apply", { ops: parsed.ops }, OPS_APPLY_TIMEOUT_MS, abort.signal);
        if (!alive()) return;
        const receipt = readDirectorOpsReceipt(applyPayload);
        if (!receipt) {
          reply({ ok: false, text: "ops.apply 回执无效", applied: 0, errors: [] });
          return;
        }
        reply(receipt.ok
          ? { ok: true, text: `已应用 ${receipt.applied} 个场景操作`, applied: receipt.applied, errors: [] }
          : { ok: false, text: receipt.message ?? "场景操作被拒绝", applied: 0, errors: receipt.errors });
      } catch (error) {
        if (!alive() || (error instanceof DOMException && error.name === "AbortError")) return;
        reply({
          ok: false,
          text: error instanceof Error ? error.message : "3D-BOX agent 调用失败",
          applied: 0,
          errors: [],
        });
      } finally {
        window.clearTimeout(chainTimer);
        if (seqRef.current === seq) setAgentBusy(false);
      }
    })();
  }, [iframeRef, replyAgentResult, requestDirectorAction, waitAssistantText, workspaceId, title, modelId, directorDenied]);

  // 卸载兜底：invalidate 在途链路 + abort + 收线 + 清 pending 计时。
  useEffect(() => () => {
    seqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    sseRef.current?.close();
    sseRef.current = null;
    pendingRef.current.forEach((entry) => entry.clear());
    pendingRef.current.clear();
  }, []);

  return { agentBusy, handleAgentRequest, handleExtensionResponse };
}
