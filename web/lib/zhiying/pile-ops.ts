import {
  getImageContentUrls,
  type NodeGroup,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-types";

/**
 * 堆叠（G2 ③ TapNow Stack 语义）：pile = 打了 kind:"pile" 标记的折叠 NodeGroup。
 * 成员仍是 workflow 里的真实节点——折叠只从渲染面剔除（stageVisibleNodes），
 * 文档/边/资产关系完整保留；不是虚拟容器。复用组籍平面单归属（appendNodeGroup）。
 */

/** 单堆成员上限（TapNow parity）。 */
export const PILE_MAX_MEMBERS = 50;
/** 堆叠组 id 前缀（生成堆叠 pile_<sourceId> / 手动堆叠 pile_<ts>）。 */
export const PILE_ID_PREFIX = "pile_";

/** 可入堆叠的节点 kind：结果/媒体语义（图片/视频/音频/文本）。
 *  ReadonlySet<string>：node.kind 已放宽到含退役 kind，has() 调用面不用再收窄。 */
export const PILEABLE_KINDS: ReadonlySet<string> = new Set(["image", "video", "audio", "text"]);

/** pile 判定：kind 标记为准；pile_ 前缀兼容标记落地前已持久化的生成堆叠。 */
export function isPileGroup(group: NodeGroup): boolean {
  return group.kind === "pile" || group.id.startsWith(PILE_ID_PREFIX);
}

/**
 * 建堆叠组：collapsed + kind 标记一次落定；成员截到 PILE_MAX_MEMBERS。
 * 单归属/换组移出交给调用方的 appendNodeGroup。
 */
export function createPileGroup(input: { id: string; title: string; nodeIds: WorkflowNodeId[] }): NodeGroup {
  return {
    id: input.id,
    title: input.title,
    nodeIds: input.nodeIds.slice(0, PILE_MAX_MEMBERS),
    collapsed: true,
    kind: "pile",
  };
}

/** 堆叠卡封面 / 画廊格的可视媒体：图片取首图，视频取 poster 帧或源址；无媒体返回 null 由调用方落图标。 */
export function pileMemberMedia(node: WorkflowNode): { type: "image" | "video"; url: string } | null {
  const content = node.content;
  if (content?.kind === "image") {
    const url = getImageContentUrls(content.urls)[0] ?? content.url;
    return url ? { type: "image", url } : null;
  }
  if (content?.kind === "video") {
    if (content.thumbnailUrl) return { type: "image", url: content.thumbnailUrl };
    if (content.videoUrl) return { type: "video", url: content.videoUrl };
  }
  const previewAsset = node.preview?.assets?.find(Boolean);
  return previewAsset ? { type: "image", url: previewAsset } : null;
}
