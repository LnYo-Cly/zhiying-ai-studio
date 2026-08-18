"use client";

import { useEffect, useRef } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/** 隐藏 file input：响应 zhiying:canvas-upload-media 事件，把文件交给 applyLocalMediaFile。 */
export function CanvasMediaUploadHost({ applyLocalMediaFile }: { applyLocalMediaFile?: (nodeId: WorkflowNodeId, file: File) => void }) {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadNodeIdRef = useRef<WorkflowNodeId | null>(null);

  useEffect(() => {
    const onUpload = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string; kind?: string }>).detail;
      const nodeId = detail?.nodeId as WorkflowNodeId | undefined;
      if (!nodeId || !mediaInputRef.current) return;
      pendingUploadNodeIdRef.current = nodeId;
      const kind = detail?.kind;
      mediaInputRef.current.accept = kind === "video" ? "video/*" : kind === "audio" ? "audio/*" : "image/*";
      mediaInputRef.current.value = "";
      mediaInputRef.current.click();
    };
    window.addEventListener("zhiying:canvas-upload-media", onUpload as EventListener);
    return () => window.removeEventListener("zhiying:canvas-upload-media", onUpload as EventListener);
  }, []);

  return (
    <input
      ref={mediaInputRef}
      type="file"
      className="hidden"
      data-canvas-media-upload
      onChange={(event) => {
        const file = event.target.files?.[0];
        const nodeId = pendingUploadNodeIdRef.current;
        pendingUploadNodeIdRef.current = null;
        event.target.value = "";
        if (file && nodeId && applyLocalMediaFile) applyLocalMediaFile(nodeId, file);
      }}
    />
  );
}
