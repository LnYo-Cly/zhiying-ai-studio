import type { Dispatch, SetStateAction } from "react";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import {
  getImageContentAssets,
  getImageContentStatus,
  type WorkflowDocument,
  type WorkflowImageAsset,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { patchNodeMedia } from "./canvas-node-media-actions";

type HydrationOptions = {
  expectedCount?: number;
  imageIndex?: number;
};

type HydrationDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
};

function nodeStatusForAssets(assets: readonly WorkflowImageAsset[]): WorkflowDocument["nodes"][number]["status"] {
  if (!assets.length) return "default";
  const status = getImageContentStatus(assets);
  return status === "loading" ? "generating" : status === "error" ? "error" : "success";
}

function resolvedAsset(url: string): WorkflowImageAsset {
  return url
    ? { url, status: "success" }
    : { url: "", status: "error", errorDetails: "生成失败" };
}

export function hydrateSubmissionMedia(
  deps: HydrationDeps,
  nodeId: WorkflowNodeId,
  assetIds: string[],
  prompt: string,
  options: HydrationOptions = {},
) {
  const projectId = deps.workflow.projectId;
  if (!projectId || !assetIds.length) return;
  void resolveAssetDeliveryUrls(projectId, assetIds)
    .then((urls) => {
      deps.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id !== nodeId) return node;
          if (node.kind === "image") {
            const content = node.content?.kind === "image" ? node.content : { kind: "image" as const };
            const currentAssets = getImageContentAssets(content.urls);
            const expectedCount = Math.max(options.expectedCount ?? 1, assetIds.length);
            const targetIndex = options.imageIndex;
            const count = Math.max(expectedCount, targetIndex === undefined ? 0 : targetIndex + 1);
            const nextAssets = targetIndex === undefined
              ? Array.from({ length: count }, (_, index) => resolvedAsset(urls[index] ?? ""))
              : Array.from({ length: Math.max(currentAssets.length, count) }, (_, index) => index === targetIndex
                ? resolvedAsset(urls[0] ?? "")
                : currentAssets[index] ?? { url: "", status: "loading" as const });
            const nextIds = targetIndex === undefined
              ? Array.from({ length: nextAssets.length }, (_, index) => assetIds[index] ?? "")
              : [...(content.assetIds ?? [])];
            while (nextIds.length < nextAssets.length) nextIds.push("");
            if (targetIndex !== undefined) nextIds[targetIndex] = assetIds[0] ?? "";
            const primary = nextAssets.find((asset) => asset.url)?.url ?? "";
            const patched = patchNodeMedia(node, "image", primary, {
              assetIds: nextIds,
              imageAssets: nextAssets,
              prompt,
              status: "success",
              progress: 100,
            });
            const nextStatus = nodeStatusForAssets(nextAssets);
            return {
              ...patched,
              status: nextStatus,
              errorDetails: nextStatus === "error"
                ? nextAssets.find((asset) => asset.status === "error")?.errorDetails || "生成失败"
                : undefined,
            };
          }
          if (node.kind !== "video" && node.kind !== "audio") return node;
          return patchNodeMedia(node, node.kind, urls[0] ?? "", {
            assetIds,
            prompt,
            status: "success",
            progress: 100,
          });
        }),
      }));
      deps.setBanner("生成结果已写入节点预览。");
    })
    .catch(() => deps.setBanner("生成结果加载失败，请重试。"));
}
