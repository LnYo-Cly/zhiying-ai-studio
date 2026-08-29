import type { WorkflowDocument, WorkflowNode } from "./workflow-types";

/** LibTV §11 media empty baseline。Composer 是画布层浮层（不在卡内），
 * 节点尺寸不随 Composer 开合变化——点击节点永远不改变大小。 */
export const MEDIA_EMPTY_BOX = { width: 350, height: 350 } as const;
export const AUDIO_EMPTY_BOX = { width: 350, height: 200 } as const;

const LEGACY_MEDIA_BOXES = new Set([
  "176x200", // old image
  "210x200", // old video
  "176x190", // old audio
]);

export function hasMediaPayload(node: WorkflowNode): boolean {
  const c = node.content;
  if (!c) return Boolean(node.preview.assets?.length);
  if (c.kind === "image") return Boolean(c.url || c.base64 || c.urls?.length || node.preview.assets?.length);
  if (c.kind === "video") return Boolean(c.videoUrl || node.preview.assets?.length);
  if (c.kind === "audio") return Boolean(c.audioUrl || c.base64 || node.preview.assets?.length);
  return false;
}

/** Resolve target width/height for image/video/audio cards. */
export function resolveMediaNodeSize(node: WorkflowNode): { width: number; height: number } | null {
  if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return null;
  if (node.kind === "audio") {
    if (hasMediaPayload(node)) return { width: 350, height: 120 };
    return { ...AUDIO_EMPTY_BOX };
  }
  // 失败且无内容：紧凑错误卡（图标+重试），不留生成中的大方骨架。
  if (node.status === "error" && !hasMediaPayload(node)) return { width: 350, height: 180 };
  return { ...MEDIA_EMPTY_BOX };
}

export function withMediaBoxApplied(node: WorkflowNode): WorkflowNode {
  // 有内容的媒体节点：盒子由内容真实尺寸所有（图片 onLoad / 视频 loadedmetadata
  // 回调 adaptMediaNodeBox 定形）。这里不能按比例参数或默认值猜——网关多数
  // 忽略比例参数，猜错会把已适配好的盒子打回方形（用户实测图片被压回 1:1）。
  if (hasMediaPayload(node)) return node;
  const size = resolveMediaNodeSize(node);
  if (!size) return node;
  if (node.box.width === size.width && node.box.height === size.height) return node;
  return { ...node, box: { ...node.box, width: size.width, height: size.height } };
}

/** Sync all media node boxes for current composer focus. */
export function syncMediaNodeBoxes(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    const next = withMediaBoxApplied(node);
    if (next !== node) changed = true;
    return next;
  });
  return changed ? { ...workflow, updatedAt: new Date().toISOString(), nodes } : workflow;
}

/** One-shot migrate of legacy toy-sized media cards to 350 baseline. */
export function migrateLegacyMediaBoxes(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return node;
    const key = `${node.box.width}x${node.box.height}`;
    if (!LEGACY_MEDIA_BOXES.has(key)) return node;
    changed = true;
    return withMediaBoxApplied(node);
  });
  return changed ? { ...workflow, nodes } : workflow;
}
