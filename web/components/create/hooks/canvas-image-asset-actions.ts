import type { Dispatch, SetStateAction } from "react";
import {
  getImageContentAssets,
  getImageContentStatus,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";

function nodeStatusForAssets(assets: ReturnType<typeof getImageContentAssets>): WorkflowDocument["nodes"][number]["status"] {
  if (!assets.length) return "default";
  const status = getImageContentStatus(assets);
  return status === "loading" ? "generating" : status === "error" ? "error" : "success";
}

/** 图片失败槽位删除后，保持 urls、assetIds、主图序号与节点状态对位。 */
export function attachImageAssetDeleteListener({
  setWorkflow,
}: {
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
}) {
  const onDelete = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; index?: number }>).detail;
    const index = detail?.index;
    if (!detail?.nodeId || typeof index !== "number" || !Number.isInteger(index) || index < 0) return;
    setWorkflow((current) => {
      const target = current.nodes.find((node) => node.id === detail.nodeId);
      if (!target?.content || target.content.kind !== "image") return current;
      const assets = getImageContentAssets(target.content.urls);
      if (index >= assets.length) return current;
      const nextAssets = assets.filter((_, assetIndex) => assetIndex !== index);
      const nextStatus = nodeStatusForAssets(nextAssets);
      const primary = nextAssets.find((asset) => asset.url)?.url;
      const nextContent = {
        ...target.content,
        url: primary,
        urls: nextAssets.length ? nextAssets : undefined,
        assetIds: target.content.assetIds?.filter((_, assetIndex) => assetIndex !== index),
        selectedIndex: nextAssets.length
          ? Math.min(target.content.selectedIndex ?? 0, nextAssets.length - 1)
          : undefined,
      };
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === detail.nodeId
          ? {
              ...node,
              status: nextStatus,
              content: nextContent,
              errorDetails: nextStatus === "error"
                ? nextAssets.find((asset) => asset.status === "error")?.errorDetails || node.errorDetails || "生成失败"
                : undefined,
              preview: { ...node.preview, assets: primary ? [primary] : [] },
            }
          : node),
      };
    });
  };
  window.addEventListener("zhiying:canvas-delete-image", onDelete);
  return () => window.removeEventListener("zhiying:canvas-delete-image", onDelete);
}

export function markImageAssetLoading(
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>,
  nodeId: WorkflowNodeId,
  index: number,
) {
  setWorkflow((current) => ({
    ...current,
    updatedAt: new Date().toISOString(),
    nodes: current.nodes.map((node) => {
      if (node.id !== nodeId || node.content?.kind !== "image") return node;
      const assets = getImageContentAssets(node.content.urls);
      if (index >= assets.length) return node;
      const nextAssets = assets.map((asset, assetIndex) => assetIndex === index
        ? { ...asset, status: "loading" as const, errorDetails: undefined }
        : asset);
      return {
        ...node,
        status: "generating" as const,
        errorDetails: undefined,
        content: { ...node.content, urls: nextAssets },
      };
    }),
  }));
}
