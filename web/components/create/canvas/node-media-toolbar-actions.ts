import { collectNodeMedia, downloadMediaItems } from "@/lib/zhiying/node-media-export";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { dispatchNodeRefine } from "./node-refine-actions";

/**
 * 媒体节点浮动工具条动作分发（workflow-node-card 迁出控规模，零行为变化）。
 * refine:* 走 G11 节点级注册表事件（zhiying:node-refine），由 canvas-node-refine 监听执行。
 */
export function dispatchMediaToolbarAction(node: WorkflowNode, action: string, hooks: {
  /** 打开局部重绘弹层（调用方持有 inpaintOpen 状态） */
  onInpaint: () => void;
  /** 打开媒体查看层；返回 false 表示无可用媒体元素 */
  onExpand: () => boolean;
}) {
  if (action.startsWith("refine:")) {
    dispatchNodeRefine(node.id, action);
    return;
  }
  if (action === "download") {
    void downloadMediaItems(collectNodeMedia(node));
    return;
  }
  if (action === "inpaint") {
    // 局部重绘：打开涂抹弹层（mask 合成+上传后经 zhiying:canvas-inpaint headless 提交）。
    const content = node.content?.kind === "image" ? node.content : null;
    if (content?.assetIds?.length) hooks.onInpaint();
    return;
  }
  if (action.startsWith("outpaint|")) {
    window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId: node.id, mode: action.slice(9) } }));
    return;
  }
  if (action === "hd" || action === "vary") {
    // 图片编辑（高清/变体）：真编辑链路——以本节点当前图为源图走 edit 路径。
    const content = node.content?.kind === "image" ? node.content : null;
    const sourceAssetId = content?.assetIds?.[0];
    if (sourceAssetId) {
      window.dispatchEvent(new CustomEvent("zhiying:composer-edit", {
        detail: {
          nodeId: node.id,
          preset: action === "hd"
            ? "提升这张图的分辨率与细节清晰度，保持构图、人物与风格完全不变"
            : "基于这张图生成一个风格延续的变体，调整光影与细节，保持主体特征",
          sourceAssetIds: [sourceAssetId],
        },
      }));
    }
    return;
  }
  if (action === "expand") {
    // requestFullscreen 在 transform 缩放的画布内不可用；改用 portal 查看层。
    hooks.onExpand();
  }
}
