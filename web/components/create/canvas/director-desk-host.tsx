"use client";

import { useEffect, useRef } from "react";
import { normalizeDirectorRoute, type DirectorProjectSnapshot, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { Route } from "@/lib/zhiying/route-editor";
import { api } from "@/lib/auth/auth-client";
import type {
  DirectorDeskCapture,
  DirectorDeskContext,
  DirectorDeskExportReceipt,
  DirectorDeskReferenceVideo,
  StorageUploadResponse,
} from "./canvas-types";
import { DirectorDeskExportBar } from "./director-desk-export-bar";
import { useDirectorFrameExport } from "../hooks/use-director-frame-export";
import { useDirectorAgent } from "../hooks/use-director-agent";

export function DirectorDeskHost({
  nodeId,
  context,
  onClose,
  onCaptures,
  onProjectSync,
  onReferenceVideo,
  onPanoramaRemoved,
  onRouteSync,
}: {
  nodeId: WorkflowNodeId;
  context: DirectorDeskContext;
  onClose: () => void;
  onCaptures: (captures: DirectorDeskCapture[]) => void;
  onProjectSync: (project: DirectorProjectSnapshot) => void;
  onReferenceVideo: (video: DirectorDeskReferenceVideo) => Promise<DirectorDeskExportReceipt>;
  onPanoramaRemoved: () => void;
  onRouteSync: (route: Route | null) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const embeddedCaptureFingerprintRef = useRef("");
  // G15 帧导出：一次一个在途 export.frame 请求，超时/失败在操作条上反馈。
  const { frameExport, request: requestFrameExport, handleResponse } = useDirectorFrameExport(nodeId, iframeRef);
  // 3D-BOX agent 链路：iframe agent-request → 场景快照 → studio-agent → ops.apply → 回执。
  const { handleAgentRequest, handleExtensionResponse: handleAgentExtensionResponse } = useDirectorAgent({ iframeRef });
  const directorUrl = `/director-desk/index.html?theme=dark&embed=canvas&instanceId=${encodeURIComponent(nodeId)}`;

  useEffect(() => {
    function syncEmbeddedCaptures() {
      const document = iframeRef.current?.contentDocument;
      if (!document) return;

      const captures = Array.from(document.querySelectorAll<HTMLImageElement>('img[alt$="缩略图"]'))
        .map((image, index) => {
          const dataUrl = image.currentSrc || image.src;
          const label = image.alt.replace(/\s*缩略图$/u, "").trim();
          return {
            dataUrl,
            fileName: `${label || `director-desk-capture-${index + 1}`}.png`,
          };
        })
        .filter((capture) => capture.dataUrl.startsWith("data:image/"));
      const fingerprint = captures.map((capture) => `${capture.fileName}:${capture.dataUrl.length}`).join("|");

      if (!fingerprint || fingerprint === embeddedCaptureFingerprintRef.current) return;
      embeddedCaptureFingerprintRef.current = fingerprint;
      onCaptures(captures);
    }

    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;

      if (event.data?.type === "storyai:director-desk-ready") {
        sendDirectorDeskContext(iframeRef.current, nodeId, context);
        window.setTimeout(syncEmbeddedCaptures, 160);
        return;
      }

      if (event.data?.type === "storyai:director-desk:response") {
        if (!handleResponse(event.data.payload)) {
          handleAgentExtensionResponse(event.data.payload);
        }
        return;
      }

      if (event.data?.type === "storyai:director-desk-agent-request") {
        handleAgentRequest(event.data.payload);
        return;
      }

      if (event.data?.type === "storyai:director-desk-close") {
        onClose();
        return;
      }

      if (event.data?.type === "storyai:director-desk-panorama-removed") {
        onPanoramaRemoved();
        return;
      }

      if (event.data?.type === "storyai:director-desk-route-synced") {
        const payload = event.data.payload;
        if (!hasRoutePayload(payload)) return;
        if (payload.route === null) {
          onRouteSync(null);
          return;
        }
        const route = normalizeDirectorRoute(payload.route);
        if (route) onRouteSync(route);
        return;
      }

      if (event.data?.type === "storyai:director-desk-captures-sent") {
        const rawCaptures = Array.isArray(event.data.payload?.captures) ? event.data.payload.captures : [];
        const nextCaptures: DirectorDeskCapture[] = rawCaptures
          .map((capture: { dataUrl?: unknown; fileName?: unknown }, index: number) => ({
            dataUrl: typeof capture.dataUrl === "string" ? capture.dataUrl : "",
            fileName: typeof capture.fileName === "string" ? capture.fileName : `director-desk-capture-${index + 1}.png`,
          }))
          .filter((capture: DirectorDeskCapture) => capture.dataUrl.startsWith("data:image/"));

        embeddedCaptureFingerprintRef.current = nextCaptures.map((capture) => `${capture.fileName}:${capture.dataUrl.length}`).join("|");
        onCaptures(nextCaptures);
        return;
      }

      if (event.data?.type === "storyai:director-desk-project-synced") {
        const payload = event.data.payload ?? {};
        if (payload.instanceId !== nodeId) return;
        const project = readDirectorProjectSnapshot(payload.project);
        if (project) onProjectSync(project);
        return;
      }

      if (event.data?.type === "storyai:director-desk-reference-video-sent") {
        const payload = event.data.payload ?? {};
        const blob = payload.video;
        if (!(blob instanceof Blob) || !blob.type.startsWith("video/") || blob.size === 0) return;
        const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
        const exportId = typeof payload.exportId === "string" ? payload.exportId.trim() : "";
        if (!exportId) return;
        const cameraPath = readDirectorCameraPath(payload.cameraPath);
        void onReferenceVideo({
          exportId,
          blob,
          fileName: typeof payload.fileName === "string" ? payload.fileName : "director-reference.webm",
          mimeType: blob.type,
          durationMs: number(payload.durationMs),
          fps: number(payload.fps),
          width: number(payload.width),
          height: number(payload.height),
          cameraPath,
        }).then((receipt) => {
          iframeRef.current?.contentWindow?.postMessage(
            { type: "storyai:director-desk-export-status", payload: receipt },
            window.location.origin
          );
        });
      }
    }

    window.addEventListener("message", handleMessage);
    const captureSyncTimer = window.setInterval(syncEmbeddedCaptures, 750);
    return () => {
      window.clearInterval(captureSyncTimer);
      window.removeEventListener("message", handleMessage);
    };
  }, [context, nodeId, onCaptures, onClose, onPanoramaRemoved, onProjectSync, onReferenceVideo, onRouteSync, handleResponse, handleAgentRequest, handleAgentExtensionResponse]);

  return (
    <section className="fixed inset-0 z-[80] bg-[#050505] text-white">
      <iframe
        ref={iframeRef}
        title="3D-BOX"
        src={directorUrl}
        className="size-full border-0"
        allow="fullscreen"
      />
      <DirectorDeskExportBar
        targets={context.referenceTargets ?? []}
        busy={frameExport.busy}
        message={frameExport.message}
        onExport={requestFrameExport}
      />
    </section>
  );
}

function sendDirectorDeskContext(iframe: HTMLIFrameElement | null, nodeId: WorkflowNodeId, context: DirectorDeskContext) {
  const target = iframe?.contentWindow;
  if (!target) return;

  target.postMessage(
    {
      type: "storyai:director-desk-session",
      payload: {
        instanceId: nodeId,
        theme: "dark",
        prompt: context.prompt,
        route: context.route ?? null,
        project: context.project ?? null,
        inputs: context.inputs.map((input) => ({
          id: input.id,
          kind: input.kind,
          title: input.title,
          summary: input.summary,
          assets: input.assets,
        })),
      },
    },
    window.location.origin
  );

  if (context.panorama) {
    target.postMessage({ type: "storyai:director-desk-panorama", payload: context.panorama }, window.location.origin);
  }
}

export function sameDirectorProjectSnapshot(left: DirectorProjectSnapshot | undefined, right: DirectorProjectSnapshot) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function readDirectorProjectSnapshot(value: unknown): DirectorProjectSnapshot | null {
  if (!isPlainRecord(value)) return null;
  const candidate = value as Partial<DirectorProjectSnapshot>;
  if (
    candidate.format !== "3d-director-desk-project"
    || candidate.schemaVersion !== 1
    || typeof candidate.exportedAt !== "string"
    || !isEmbeddedDirectorProject(candidate.project)
  ) {
    return null;
  }
  return candidate as DirectorProjectSnapshot;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Mirrors the versioned project contract enforced by the embedded editor. */
function isEmbeddedDirectorProject(value: unknown): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false;
  return value.version === 1
    && isPlainRecord(value.scene)
    && typeof value.scene.backgroundColor === "string"
    && Array.isArray(value.assets)
    && Array.isArray(value.objects)
    && Array.isArray(value.cameras);
}

function readDirectorCameraPath(value: unknown): Array<{ fov: number; position: number[]; target: number[] }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((point) => {
    if (!point || typeof point !== "object" || Array.isArray(point)) return [];
    const candidate = point as { fov?: unknown; position?: unknown; target?: unknown };
    if (
      typeof candidate.fov !== "number"
      || !Number.isFinite(candidate.fov)
      || !Array.isArray(candidate.position)
      || !Array.isArray(candidate.target)
      || !candidate.position.every((item) => typeof item === "number" && Number.isFinite(item))
      || !candidate.target.every((item) => typeof item === "number" && Number.isFinite(item))
    ) {
      return [];
    }
    return [{
      fov: candidate.fov,
      position: [...candidate.position] as number[],
      target: [...candidate.target] as number[],
    }];
  });
}

export function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("无法读取导出视频"));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("导出视频编码失败"));
    reader.readAsDataURL(blob);
  });
}

export async function uploadDirectorDeskData(base64: string, contentType: string, kind: string, projectId: string) {
  const data = await api<StorageUploadResponse>("/api/v1/storage/upload-base64", {
    method: "POST",
    body: { base64, contentType, kind, projectId },
  });
  const storageUri = typeof data?.url === "string" ? data.url.trim() : "";
  if (data?.ok !== true || !storageUri) {
    const message = typeof data?.error === "string" ? data.error : "宿主存储未返回有效结果";
    throw new Error(message);
  }
  return storageUri;
}


function hasRoutePayload(value: unknown): value is { route: unknown } {
  return typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, "route");
}
