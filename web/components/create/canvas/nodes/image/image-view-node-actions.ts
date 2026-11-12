/**
 * 图片查看/本地变换节点动作监听（zhiying:* window 事件 → workflow 写入）。
 *
 * 挂载点：canvas-outpaint-actions 的 attachOutpaintListener（与局部重绘/扩图
 * 同一 attachImageEditListeners 入口），每次 workflow 变化重挂：
 *  - 附挂时跑一次 syncImageViewNodeInputs，把入边图片物化进 content.data；
 *  - transform 系列（裁剪/宫格/尺寸/标注）全部本地 canvas 出真实像素，
 *    结果落派生 image 节点（reference 边回源），项目内持久化、本地画布留
 *    blob 预览并在 banner 说明未入库；
 *  - view-create 派生 panorama/colorgrade/compare 节点并连线；
 *  - colorgrade-commit 把调色像素图写进 data.outputUrl + preview.assets，
 *    下游/导出拿到的就是真实调色结果（produces:"image" 的兑现点）；
 *  - view-node-patch 叶子交互状态（视角/投影/参数）回写 content.data。
 */
import { isAssetDeliveryUrlExpiring, persistCanvasMediaFile, resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type { Dispatch, SetStateAction } from "react";
import { getSpawnPosition } from "../../canvas-utils";
import { isImageViewNodeKind, mergeViewNodeData, nodePrimaryImageUrl, readImageViewData, syncImageViewNodeInputs, type ColorgradeData, type ImageViewNodeKind } from "./image-view-node-data";
import { COLORGRADE_DEFAULTS, PANORAMA_DEFAULT_VIEW, type NormalizedRect, type PanoramaProjection, type RotateDirection } from "./image-transform";
import {
  blobToPngFile,
  loadImage,
  renderAnnotateBlob,
  renderCropBlob,
  renderGridTileBlobs,
  renderResizeBlob,
  renderRotateBlob,
  type AnnotateStroke,
} from "./image-transform-render";

type ListenerArgs = {
  workflow: WorkflowDocument;
  setBanner: (message: string) => void;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
};

const VIEW_NODE_LABELS: Record<ImageViewNodeKind, string> = { panorama: "全景", compare: "对比", colorgrade: "调色" };

function projectIdOf(workflow: WorkflowDocument): string | null {
  return workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : null;
}

/** 产出图持久化：有项目→RustFS 资产；本地画布→blob 预览 URL（banner 说明未入库）。 */
async function persistResultBlob(args: ListenerArgs, blob: Blob, name: string): Promise<{ url: string; assetId?: string; persisted: boolean }> {
  const projectId = projectIdOf(args.workflow);
  if (!projectId) return { url: URL.createObjectURL(blob), persisted: false };
  const saved = await persistCanvasMediaFile(projectId, blobToPngFile(blob, name), "image");
  return { url: saved.url, assetId: saved.assetId, persisted: true };
}

/** 派生 image 节点 + reference 边回源（与 upscale/frame-extract 同一落点模式）。 */
function spawnImageResultNode(args: ListenerArgs, sourceNodeId: WorkflowNodeId, spec: {
  title: string;
  urls: string[];
  assetIds?: string[];
}) {
  args.setWorkflow((current) => {
    const source = current.nodes.find((node) => node.id === sourceNodeId);
    if (!source || !spec.urls.length) return current;
    const inserted = addWorkflowNode(current, "image", getSpawnPosition("image", source, current), {
      title: spec.title,
      status: "success",
      content: {
        kind: "image",
        url: spec.urls[0],
        urls: spec.urls.map((url) => ({ url })),
        assetIds: spec.assetIds,
      },
      preview: { kind: "image", assets: [spec.urls[0]], caption: spec.title },
    });
    if (!inserted.nodeId) return current;
    return connectWorkflowNodes(inserted.workflow, sourceNodeId, inserted.nodeId, "reference").workflow;
  });
}

/** zhiying:image-transform — 本地变换（裁剪/宫格/尺寸/标注）。 */
function onTransform(args: ListenerArgs) {
  return async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; op?: string; params?: Record<string, unknown> }>).detail;
    if (!detail?.nodeId || !detail.op) return;
    const node = args.workflow.nodes.find((item) => item.id === detail.nodeId);
    const url = node ? nodePrimaryImageUrl(node) : null;
    if (!node || !url) { args.setBanner("本地变换失败：节点没有可处理的图片。"); return; }
    const params = detail.params ?? {};
    try {
      const image = await loadImage(url);
      const base = node.title || "图片";
      if (detail.op === "slice") {
        const cols = Number(params.cols) || 3;
        const rows = Number(params.rows) || 3;
        const blobs = await renderGridTileBlobs(image, cols, rows);
        const saved = await Promise.all(blobs.map((blob, index) => persistResultBlob(args, blob, `${base}-宫格-${index + 1}.png`)));
        spawnImageResultNode(args, node.id, {
          title: `${base}·宫格${cols}×${rows}`,
          urls: saved.map((item) => item.url),
          assetIds: saved.map((item) => item.assetId).filter((id): id is string => Boolean(id)),
        });
        args.setBanner(`已切 ${saved.length} 张宫格图片${saved[0]?.persisted ? "" : "（本地预览，未入库）"}。`);
        return;
      }
      if (detail.op === "rotate") {
        const direction: RotateDirection = params.direction === "left" ? "left" : "right";
        const blob = await renderRotateBlob(image, direction);
        const suffix = direction === "left" ? "左转" : "右转";
        const saved = await persistResultBlob(args, blob, `${base}-${suffix}.png`);
        spawnImageResultNode(args, node.id, { title: `${base}·${suffix}`, urls: [saved.url], assetIds: saved.assetId ? [saved.assetId] : undefined });
        args.setBanner(`已生成${suffix}图片${saved.persisted ? "" : "（本地预览，未入库）"}。`);
        return;
      }
      const opSpec = detail.op === "crop"
        ? { blob: () => renderCropBlob(image, params.rect as NormalizedRect), suffix: "裁剪", file: "crop" }
        : detail.op === "resize"
          ? { blob: () => renderResizeBlob(image, params as { scale?: number; width?: number; height?: number }), suffix: "尺寸", file: "resize" }
          : detail.op === "annotate"
            ? { blob: () => renderAnnotateBlob(image, (params.strokes ?? []) as AnnotateStroke[]), suffix: "标注", file: "annotate" }
            : null;
      if (!opSpec) { args.setBanner(`未知的本地变换：${detail.op}`); return; }
      const blob = await opSpec.blob();
      const saved = await persistResultBlob(args, blob, `${base}-${opSpec.file}.png`);
      spawnImageResultNode(args, node.id, { title: `${base}·${opSpec.suffix}`, urls: [saved.url], assetIds: saved.assetId ? [saved.assetId] : undefined });
      args.setBanner(`已生成${opSpec.suffix}图片${saved.persisted ? "" : "（本地预览，未入库）"}。`);
    } catch (error) {
      args.setBanner("本地变换失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
}

/**
 * zhiying:image-edit-copy — 创建编辑副本：空的图片节点 + 从原节点连一条
 * reference 边（原图成为它的参考输入，composer 按既有连线→引用派生规则识别）。
 * 不触发生成，原节点不变。放置/连线复用 getSpawnPosition / addWorkflowNode
 * 的 connectFromNodeId，不新造逻辑。
 */
function onEditCopy(args: ListenerArgs) {
  return (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string }>).detail;
    if (!detail?.nodeId) return;
    args.setWorkflow((current) => {
      const source = current.nodes.find((node) => node.id === detail.nodeId);
      if (!source || source.kind !== "image") return current;
      const inserted = addWorkflowNode(current, "image", getSpawnPosition("image", source, current), {
        title: `${source.title || "图片"}·编辑副本`,
        status: "default",
        connectFromNodeId: source.id,
      });
      return inserted.workflow;
    });
    args.setBanner("已创建编辑副本，原图已作为参考输入连入。");
  };
}

/** zhiying:view-node-create — 从图片节点派生查看类节点并连线。 */
function onViewNodeCreate(args: ListenerArgs) {
  return (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; kind?: string; projection?: string }>).detail;
    if (!detail?.nodeId || !detail.kind || !isImageViewNodeKind(detail.kind)) return;
    const kind = detail.kind;
    const node = args.workflow.nodes.find((item) => item.id === detail.nodeId);
    const url = node ? nodePrimaryImageUrl(node) : null;
    if (!node || !url) { args.setBanner(`创建${VIEW_NODE_LABELS[kind]}失败：节点没有图片。`); return; }
    const projection: PanoramaProjection = detail.projection === "cylindrical" ? "cylindrical" : "spherical";
    args.setWorkflow((current) => {
      const source = current.nodes.find((item) => item.id === detail.nodeId);
      if (!source) return current;
      const data = kind === "panorama"
        ? { sourceUrls: [url], sourceNodeIds: [source.id], labels: [source.title || source.id], projection, view: PANORAMA_DEFAULT_VIEW }
        : kind === "colorgrade"
          ? { sourceUrls: [url], sourceNodeIds: [source.id], labels: [source.title || source.id], params: COLORGRADE_DEFAULTS }
          : { sourceUrls: [url], sourceNodeIds: [source.id], labels: [source.title || source.id] };
      const inserted = addWorkflowNode(current, kind, getSpawnPosition(kind, source, current), {
        title: `${source.title || "图片"}·${VIEW_NODE_LABELS[kind]}`,
        status: "default",
        content: { kind, data },
        preview: kind === "panorama" ? { kind: "image", assets: [url], caption: "全景" } : undefined,
        connectFromNodeId: source.id,
      });
      return inserted.workflow;
    });
    args.setBanner(`已创建${VIEW_NODE_LABELS[kind]}节点${kind === "compare" ? "，再连一路图片即可对比" : ""}。`);
  };
}

/** zhiying:colorgrade-commit — 叶子已渲染好的调色像素图回写。 */
function onColorgradeCommit(args: ListenerArgs) {
  return async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; params?: unknown; blob?: Blob }>).detail;
    if (!detail?.nodeId || !(detail.blob instanceof Blob)) return;
    try {
      const saved = await persistResultBlob(args, detail.blob, `调色-${detail.nodeId}.png`);
      args.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id !== detail.nodeId || node.content?.kind !== "colorgrade") return node;
          return {
            ...node,
            status: "success" as const,
            content: mergeViewNodeData(node.content, {
              params: detail.params,
              outputUrl: saved.url,
              outputAssetId: saved.assetId,
              outputAt: new Date().toISOString(),
            }),
            preview: { ...node.preview, kind: "image", assets: [saved.url], caption: "调色" },
          };
        }),
      }));
      args.setBanner(`调色结果已写入节点${saved.persisted ? "" : "（本地预览，未入库）"}，下游引用即调色图。`);
    } catch (error) {
      args.setBanner("调色输出失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
}

/** zhiying:panorama-capture — 全景当前视口截图 → 派生 image 节点。 */
function onPanoramaCapture(args: ListenerArgs) {
  return async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; blob?: Blob }>).detail;
    if (!detail?.nodeId || !(detail.blob instanceof Blob)) return;
    const node = args.workflow.nodes.find((item) => item.id === detail.nodeId);
    try {
      const saved = await persistResultBlob(args, detail.blob, `全景截图-${detail.nodeId}.png`);
      spawnImageResultNode(args, node?.id ?? (detail.nodeId as WorkflowNodeId), {
        title: `${node?.title || "全景"}·截图`,
        urls: [saved.url],
        assetIds: saved.assetId ? [saved.assetId] : undefined,
      });
      args.setBanner(`全景截图已回写为图片节点${saved.persisted ? "" : "（本地预览，未入库）"}。`);
    } catch (error) {
      args.setBanner("全景截图失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
}

/** zhiying:view-node-patch — 叶子交互状态回写 content.data（视角/投影/参数，合并不丢字段）。 */
function onViewNodePatch(args: ListenerArgs) {
  return (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; patch?: Record<string, unknown> }>).detail;
    if (!detail?.nodeId || !detail.patch) return;
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        if (node.id !== detail.nodeId || !node.content || !isImageViewNodeKind(node.content.kind)) return node;
        const content = mergeViewNodeData(node.content, detail.patch!);
        return content === node.content ? node : { ...node, content };
      }),
    }));
  };
}

/** colorgrade 输出 URL 自愈：data.outputUrl/preview.assets 存的是签名投递地址，
 *  而 sanitize/rehydrateWorkflowMedia 只管 image/video/audio/character——
 *  assetId 在手则重签；本地 blob:/无 assetId 的死链剥掉回「未输出」诚实态，
 *  源图可达时叶子的自动提交会重新渲染出真实输出，不留假成功壳。 */
function refreshViewNodeOutputs(args: ListenerArgs) {
  const projectId = projectIdOf(args.workflow);
  for (const node of args.workflow.nodes) {
    if (node.kind !== "colorgrade" || node.content?.kind !== "colorgrade") continue;
    const data = readImageViewData(node) as ColorgradeData;
    const outputUrl = typeof data.outputUrl === "string" ? data.outputUrl : "";
    if (!outputUrl || (!outputUrl.startsWith("blob:") && !isAssetDeliveryUrlExpiring(outputUrl))) continue;
    const assetId = typeof data.outputAssetId === "string" ? data.outputAssetId : "";
    const patch = (url: string | undefined) => args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((item) => {
        if (item.id !== node.id || item.content?.kind !== "colorgrade") return item;
        return {
          ...item,
          content: mergeViewNodeData(item.content, { outputUrl: url }),
          preview: { ...item.preview, assets: url ? [url] : (item.preview.assets ?? []).filter((a) => a !== outputUrl) },
        };
      }),
    }));
    if (assetId && projectId) {
      void resolveAssetDeliveryUrls(projectId, [assetId], { forceRefresh: true })
        .then(([url]) => patch(url || undefined))
        .catch(() => patch(undefined));
    } else {
      patch(undefined);
    }
  }
}

export function attachImageViewNodeListeners(args: ListenerArgs) {
  // 入边→content.data 物化（重挂即 reconcile；值相同不写，不会自循环）。
  const synced = syncImageViewNodeInputs(args.workflow);
  if (synced.changed) args.setWorkflow(synced.workflow);
  refreshViewNodeOutputs(args);
  const transform = onTransform(args);
  const editCopy = onEditCopy(args);
  const createView = onViewNodeCreate(args);
  const grade = onColorgradeCommit(args);
  const capture = onPanoramaCapture(args);
  const patch = onViewNodePatch(args);
  window.addEventListener("zhiying:image-transform", transform);
  window.addEventListener("zhiying:image-edit-copy", editCopy);
  window.addEventListener("zhiying:view-node-create", createView);
  window.addEventListener("zhiying:colorgrade-commit", grade);
  window.addEventListener("zhiying:panorama-capture", capture);
  window.addEventListener("zhiying:view-node-patch", patch);
  return () => {
    window.removeEventListener("zhiying:image-transform", transform);
    window.removeEventListener("zhiying:image-edit-copy", editCopy);
    window.removeEventListener("zhiying:view-node-create", createView);
    window.removeEventListener("zhiying:colorgrade-commit", grade);
    window.removeEventListener("zhiying:panorama-capture", capture);
    window.removeEventListener("zhiying:view-node-patch", patch);
  };
}
