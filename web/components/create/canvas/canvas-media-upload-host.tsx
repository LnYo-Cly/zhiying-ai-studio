"use client";

import { useEffect, useRef } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type UploadDetail = {
  nodeId?: string;
  kind?: string;
  createIfMissing?: boolean;
};

/** 隐藏 file input + 画布轻量 banner 事件桥。 */
export function CanvasMediaUploadHost({
  applyLocalMediaFile,
  createNodeFromFile,
  setBanner,
}: {
  applyLocalMediaFile?: (nodeId: WorkflowNodeId, file: File) => void;
  createNodeFromFile?: (file: File) => WorkflowNodeId | null | Promise<WorkflowNodeId | null>;
  setBanner?: (message: string) => void;
}) {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRef = useRef<UploadDetail | null>(null);

  useEffect(() => {
    const onUpload = (event: Event) => {
      const detail = (event as CustomEvent<UploadDetail>).detail ?? {};
      if (!mediaInputRef.current) return;
      if (!detail.nodeId && !detail.createIfMissing) return;
      pendingRef.current = detail;
      const kind = detail.kind;
      mediaInputRef.current.accept = detail.createIfMissing && !kind
        ? "image/*,video/*,audio/*,text/plain,.txt,.md"
        : kind === "video"
          ? "video/*"
          : kind === "audio"
            ? "audio/*"
            : kind === "text"
              ? "text/plain,.txt,.md"
              : "image/*";
      mediaInputRef.current.value = "";
      mediaInputRef.current.click();
    };
    const onBanner = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      if (message && setBanner) setBanner(message);
    };
    window.addEventListener("zhiying:canvas-upload-media", onUpload as EventListener);
    window.addEventListener("zhiying:canvas-banner", onBanner as EventListener);
    return () => {
      window.removeEventListener("zhiying:canvas-upload-media", onUpload as EventListener);
      window.removeEventListener("zhiying:canvas-banner", onBanner as EventListener);
    };
  }, [setBanner]);

  return (
    <input
      ref={mediaInputRef}
      type="file"
      name="canvas-media-upload"
      className="hidden"
      data-canvas-media-upload
      onChange={async (event) => {
        const file = event.target.files?.[0];
        const pending = pendingRef.current;
        pendingRef.current = null;
        event.target.value = "";
        if (!file || !pending) return;
        const nodeId = pending.nodeId as WorkflowNodeId | undefined;
        if (nodeId && applyLocalMediaFile && (file.type.startsWith("image/") || file.type.startsWith("video/") || file.type.startsWith("audio/"))) {
          applyLocalMediaFile(nodeId, file);
        } else if (!nodeId && pending.createIfMissing && createNodeFromFile) {
          // 新建路径：createNodeFromFile 内部已用插入后 workflow 应用媒体，勿重复 apply。
          await createNodeFromFile(file);
        }
      }}
    />
  );
}
