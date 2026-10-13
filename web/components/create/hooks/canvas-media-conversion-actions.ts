/**
 * media-conversion 节点动作监听（zhiying:media-conversion-done → workflow 写入）。
 *
 * 挂载点：use-canvas-event-listeners，随 workflow 变更重挂（与 image-view 同模式）：
 *  - 附挂时跑 syncMediaConversionInputs，把入边上游产出物化进 content.data.input；
 *  - 叶子派发 done（产物 blob/真实失败/取消）：产物经 persistCanvasMediaFile 落
 *    项目资产（无项目退化为会话内 object URL 并 banner 说明），写回
 *    content.data.output + preview + status——produces 的兑现点，下游引用即产物；
 *  - 附挂时自愈陈旧输出：assetId 在手按签名续期，blob: 死链剥除回未输出诚实态。
 */
import type { Dispatch, SetStateAction } from "react";
import {
  isAssetDeliveryUrlExpiring,
  persistCanvasMediaFile,
  resolveAssetDeliveryUrls,
} from "@/lib/zhiying/canvas-media-persist";
import {
  MEDIA_CONVERSION_DONE_EVENT,
  readConversionOutput,
  syncMediaConversionInputs,
  type MediaConversionDoneDetail,
} from "@/lib/zhiying/media-conversion";
import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
};

function projectIdOf(workflow: WorkflowDocument): string | null {
  return workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : null;
}

function isConversionNode(node: WorkflowNode | undefined, nodeId: WorkflowNodeId) {
  return node?.id === nodeId && node.content?.kind === "media-conversion";
}

function patchNode(args: Args, nodeId: WorkflowNodeId, patch: (node: WorkflowNode) => WorkflowNode) {
  args.setWorkflow((current) => ({
    ...current,
    updatedAt: new Date().toISOString(),
    nodes: current.nodes.map((node) => (isConversionNode(node, nodeId) ? patch(node) : node)),
  }));
}

/** 产物持久化：有项目→RustFS 资产；本地画布→会话内 object URL（banner 说明未入库）。 */
async function persistOutput(args: Args, blob: Blob, name: string, kind: "image" | "video"): Promise<{ url: string; assetId?: string; persisted: boolean }> {
  const projectId = projectIdOf(args.workflow);
  if (!projectId) return { url: URL.createObjectURL(blob), persisted: false };
  const saved = await persistCanvasMediaFile(projectId, new File([blob], name, { type: blob.type }), kind);
  return { url: saved.url, assetId: saved.assetId, persisted: true };
}

function onConversionDone(args: Args) {
  return async (event: Event) => {
    const detail = (event as CustomEvent<MediaConversionDoneDetail>).detail;
    if (!detail?.nodeId) return;
    const nodeId = detail.nodeId;
    if (!args.workflow.nodes.some((node) => isConversionNode(node, nodeId))) return;
    if (detail.status === "cancelled") {
      patchNode(args, nodeId, (node) => (node.status === "error" ? { ...node, status: "default" as const, errorDetails: undefined } : node));
      return;
    }
    if (detail.status === "failed") {
      const message = detail.error || "转换失败";
      patchNode(args, nodeId, (node) => ({ ...node, status: "error" as const, errorDetails: message }));
      args.setBanner(`媒体转换失败：${message}`);
      return;
    }
    if (!(detail.blob instanceof Blob) || !detail.kind) return;
    const input = args.workflow.nodes.find((node) => node.id === nodeId);
    const sourceUrl = input?.content?.kind === "media-conversion"
      ? (input.content.data?.input as { url?: string } | undefined)?.url
      : undefined;
    try {
      const name = detail.name || `converted.${detail.kind === "image" ? "png" : "mp4"}`;
      const saved = await persistOutput(args, detail.blob, name, detail.kind);
      const output = {
        kind: detail.kind,
        url: saved.url,
        assetId: saved.assetId,
        name,
        mimeType: detail.blob.type || undefined,
        sourceUrl,
        at: new Date().toISOString(),
      };
      patchNode(args, nodeId, (node) => ({
        ...node,
        status: "success" as const,
        errorDetails: undefined,
        content: { kind: "media-conversion", data: { ...contentData(node.content), output } },
        preview: { ...node.preview, kind: detail.kind === "video" ? "video" as const : "image" as const, assets: [saved.url], caption: name },
      }));
      args.setBanner(`转换结果已写入节点${saved.persisted ? "" : "（本地预览，未入库）"}，下游引用即产物。`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "产物入库失败";
      patchNode(args, nodeId, (node) => ({ ...node, status: "error" as const, errorDetails: message }));
      args.setBanner(`媒体转换失败：${message}`);
    }
  };
}

/** content 的 data 载荷安全读取：只有最小分支带 data，其余返回空对象。 */
function contentData(content: NodeContent | undefined): Record<string, unknown> {
  return content && "data" in content && content.data ? content.data : {};
}

/** 输出 URL 自愈：assetId 在手重签投递地址；blob: 死链剥除回未输出诚实态。 */
function refreshConversionOutputs(args: Args) {
  const projectId = projectIdOf(args.workflow);
  for (const node of args.workflow.nodes) {
    if (node.content?.kind !== "media-conversion") continue;
    const output = readConversionOutput(node);
    if (!output?.url || (!output.url.startsWith("blob:") && !isAssetDeliveryUrlExpiring(output.url))) continue;
    const patch = (url: string | undefined) => patchNode(args, node.id, (item) => {
      const data = contentData(item.content);
      if (!url) {
        const { output: _dropped, ...rest } = data as Record<string, unknown>;
        return {
          ...item,
          status: item.status === "success" ? "default" as const : item.status,
          content: { ...item.content!, data: rest },
          preview: { ...item.preview, assets: (item.preview.assets ?? []).filter((a) => a !== output.url) },
        };
      }
      return {
        ...item,
        content: { ...item.content!, data: { ...data, output: { ...output, url } } },
        preview: { ...item.preview, assets: [url], caption: output.name },
      };
    });
    if (output.assetId && projectId) {
      void resolveAssetDeliveryUrls(projectId, [output.assetId], { forceRefresh: true })
        .then(([url]) => patch(url || undefined))
        .catch(() => patch(undefined));
    } else {
      patch(undefined);
    }
  }
}

export function attachMediaConversionListener(args: Args) {
  // 入边→content.data.input 物化（重挂即 reconcile；值相同不写，不会自循环）。
  const synced = syncMediaConversionInputs(args.workflow);
  if (synced.changed) args.setWorkflow(synced.workflow);
  refreshConversionOutputs(args);
  const done = onConversionDone(args);
  window.addEventListener(MEDIA_CONVERSION_DONE_EVENT, done);
  return () => window.removeEventListener(MEDIA_CONVERSION_DONE_EVENT, done);
}
