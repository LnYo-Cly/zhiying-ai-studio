import { collectNodeMedia, downloadMediaItems } from "@/lib/zhiying/node-media-export";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { dispatchNodeRefine } from "./node-refine-actions";
import { IMAGE_MODEL_EDIT_PRESETS, isImageModelEditKey } from "./nodes/image/image-edit-presets";

/**
 * 媒体节点浮动工具条动作分发（workflow-node-card 迁出控规模，零行为变化）。
 * refine:* 走 G11 节点级注册表事件（zhiying:node-refine），由 canvas-node-refine 监听执行。
 */
export function dispatchMediaToolbarAction(node: WorkflowNode, action: string, hooks: {
  /** 打开局部重绘弹层（调用方持有 inpaintOpen 状态） */
  onInpaint: () => void;
  /** 打开媒体查看层；返回 false 表示无可用媒体元素 */
  onExpand: () => boolean;
  /** 打开视频字幕 dialog（调用方持有 subtitleOpen 状态） */
  onSubtitle?: () => void;
  /** 文本下载/放大编辑（卡内回调经 hooks 回递，头条文本动作收口于此） */
  onDownloadText?: () => void;
  onExpandText?: () => void;
}) {
  if (action === "text-download") {
    hooks.onDownloadText?.();
    return;
  }
  if (action === "text-expand") {
    hooks.onExpandText?.();
    return;
  }
  if (action.startsWith("refine:")) {
    dispatchNodeRefine(node.id, action);
    return;
  }
  if (action === "download") {
    void downloadMediaItems(collectNodeMedia(node));
    return;
  }
  if (action === "history") {
    // K4 节点级媒体版本历史：打开该节点的历次成功生成（NodeMediaHistoryMount 认领）。
    window.dispatchEvent(new CustomEvent("zhiying:node-media-history-open", { detail: { nodeId: node.id } }));
    return;
  }
  // ── LibTV1.5 节点动作链（每项都落真实执行面：window 事件 → create/hooks 监听器）──
  if (action === "reshoot") {
    // 非破坏重渲/修复：同参数重生成。有完稿内容→D2 派生新节点；失败/空节点→原位重试。
    window.dispatchEvent(new CustomEvent("zhiying:node-reshoot", { detail: { nodeId: node.id } }));
    return;
  }
  const videoContent = node.content?.kind === "video" ? node.content : null;
  if (action === "tail-frame") {
    // 尾帧→下镜首帧参考：mediabunny 抽尾帧 → 资产 → 图片节点（Retake ③ 既有监听）。
    if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:video-extract-frame", { detail: { nodeId: node.id } }));
    }
    return;
  }
  if (action.startsWith("continue:")) {
    // 智能续写（prompt 级实现）：尾帧 → 新视频节点首帧参考，提交续写生成。
    if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:video-continue", { detail: { nodeId: node.id, prompt: action.slice(9) } }));
    }
    return;
  }
  if (action.startsWith("frames:")) {
    // 逐帧拉片：按间隔批量抽帧 → 单图片节点多帧画廊。
    if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:video-extract-frames", { detail: { nodeId: node.id, spec: action.slice(7) } }));
    }
    return;
  }
  if (action === "extract-audio") {
    // 提取音频：需已入库视频（assetIds），后端 FFmpeg 抽音轨后 spawn 音频节点。
    const assetId = videoContent?.assetIds?.[0];
    if (videoContent?.videoUrl && assetId) {
      window.dispatchEvent(new CustomEvent("zhiying:video-extract-audio", { detail: { nodeId: node.id, assetId } }));
    } else if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:canvas-banner", { detail: { message: "该视频尚未入库，无法提取音频。" } }));
    }
    return;
  }
  if (action === "subtitle") {
    // 视频字幕：预览 + 转写 + SRT 导出（卡内 dialog，transcription-v1 真实链路）。
    if (videoContent?.videoUrl) hooks.onSubtitle?.();
    return;
  }
  if (action === "to-timeline") {
    // 送往智能剪辑：截取走时间线（劈切/裁剪/导出），本动作只建节点+连线。
    if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:video-to-timeline", { detail: { nodeId: node.id } }));
    }
    return;
  }
  if (action.startsWith("title-card:")) {
    // 创意片头：首帧 + 片名排版 → canvas 合成片头图节点。
    if (videoContent?.videoUrl) {
      window.dispatchEvent(new CustomEvent("zhiying:video-title-card", { detail: { nodeId: node.id, title: action.slice(11) } }));
    }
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
  // 图片模型编辑统一出口：hd/vary/edit-prompt 同走 composer-edit（预填提示词+源图资产）。
  const emitComposerEdit = (preset: string) => {
    const content = node.content?.kind === "image" ? node.content : null;
    const sourceAssetId = content?.assetIds?.[0];
    if (!sourceAssetId) {
      window.dispatchEvent(new CustomEvent("zhiying:canvas-banner", { detail: { message: "该图片尚未入库，无法发起模型编辑。" } }));
      return;
    }
    window.dispatchEvent(new CustomEvent("zhiying:composer-edit", {
      detail: { nodeId: node.id, preset, sourceAssetIds: [sourceAssetId] },
    }));
  };
  if (action === "hd" || action === "vary") {
    // 图片编辑（高清/变体）：真编辑链路——以本节点当前图为源图走 edit 路径。
    emitComposerEdit(action === "hd"
      ? "提升这张图的分辨率与细节清晰度，保持构图、人物与风格完全不变"
      : "基于这张图生成一个风格延续的变体，调整光影与细节，保持主体特征");
    return;
  }
  if (action.startsWith("edit-prompt|")) {
    // 模型编辑组（文字编辑/表情/质感/多角度/打光/设定图/AI全景）：编辑提示词预设 → composer-edit。
    const key = action.slice("edit-prompt|".length);
    if (isImageModelEditKey(key)) emitComposerEdit(IMAGE_MODEL_EDIT_PRESETS[key]);
    return;
  }
  if (action === "edit-copy") {
    // Y11a K2：创建编辑副本——空图片节点 + 原图作为参考输入，不触发生成。
    window.dispatchEvent(new CustomEvent("zhiying:image-edit-copy", { detail: { nodeId: node.id } }));
    return;
  }
  if (action.startsWith("transform|")) {
    // 本地变换（裁剪/宫格/尺寸/标注/旋转）：transform|<op>|<params-json> → canvas 真实像素处理。
    const second = action.indexOf("|", "transform|".length);
    const op = second < 0 ? action.slice("transform|".length) : action.slice("transform|".length, second);
    let params: Record<string, unknown> = {};
    if (second >= 0) {
      try { params = JSON.parse(action.slice(second + 1)) as Record<string, unknown>; } catch { params = {}; }
    }
    if (op) window.dispatchEvent(new CustomEvent("zhiying:image-transform", { detail: { nodeId: node.id, op, params } }));
    return;
  }
  if (action.startsWith("view-create|")) {
    // 查看节点派生：view-create|panorama|spherical|cylindrical、view-create|colorgrade、view-create|compare。
    const parts = action.split("|");
    const kind = parts[1];
    const projection = parts[2];
    if (kind) {
      window.dispatchEvent(new CustomEvent("zhiying:view-node-create", {
        detail: { nodeId: node.id, kind, projection },
      }));
    }
    return;
  }
  if (action === "expand") {
    // requestFullscreen 在 transform 缩放的画布内不可用；改用 portal 查看层。
    hooks.onExpand();
  }
}
