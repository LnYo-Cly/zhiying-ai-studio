"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { dispatchDirectorFrameExport } from "./director-desk-frame-export";

/**
 * G15 export.frame 请求生命周期（director-desk-host 迁出控规模）：
 * 一次一个在途请求（requestId 配对），15s 超时；成功把 dataUrl 派发成画布事件。
 */
export function useDirectorFrameExport(nodeId: WorkflowNodeId, iframeRef: RefObject<HTMLIFrameElement | null>) {
  const pendingRef = useRef<{ requestId: string; targetNodeId?: WorkflowNodeId; timer: number } | null>(null);
  const [frameExport, setFrameExport] = useState<{ busy: boolean; message?: string }>({ busy: false });

  const request = useCallback((targetNodeId?: WorkflowNodeId) => {
    const target = iframeRef.current?.contentWindow;
    if (!target || pendingRef.current) return;
    const requestId = `frame-${Date.now()}`;
    pendingRef.current = {
      requestId,
      targetNodeId,
      timer: window.setTimeout(() => {
        pendingRef.current = null;
        setFrameExport({ busy: false, message: "帧导出超时，请重试" });
      }, 15_000),
    };
    setFrameExport({ busy: true });
    target.postMessage(
      {
        type: "storyai:director-desk:request",
        payload: {
          requestId,
          action: "export.frame",
          options: { fileName: "director-frame.png", position: "current", quality: "1080p" },
        },
      },
      window.location.origin,
    );
  }, [iframeRef]);

  /** postMessage response 路由：属于本请求（requestId 匹配）才消化并返回 true。 */
  const handleResponse = useCallback((payload: unknown): boolean => {
    const response = (payload ?? {}) as {
      requestId?: unknown; action?: unknown; ok?: unknown;
      data?: { dataUrl?: unknown; fileName?: unknown };
      error?: { message?: unknown };
    };
    const pending = pendingRef.current;
    if (!pending || response.requestId !== pending.requestId) return false;
    window.clearTimeout(pending.timer);
    pendingRef.current = null;
    const dataUrl = typeof response.data?.dataUrl === "string" ? response.data.dataUrl : "";
    if (response.action !== "export.frame" || response.ok !== true || !dataUrl.startsWith("data:image/")) {
      const message = typeof response.error?.message === "string" ? response.error.message : "帧导出失败";
      setFrameExport({ busy: false, message });
      return true;
    }
    setFrameExport({ busy: false });
    dispatchDirectorFrameExport({
      directorNodeId: nodeId,
      targetNodeId: pending.targetNodeId,
      capture: {
        dataUrl,
        fileName: typeof response.data?.fileName === "string" ? response.data.fileName : "director-frame.png",
      },
    });
    return true;
  }, [nodeId]);

  // 卸载兜底：清掉在途请求的超时计时器。
  useEffect(() => () => {
    if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
  }, []);

  return { frameExport, request, handleResponse };
}
