/**
 * 「AI 图片素材」全流程模板：首页官方示例 → 可直接生成的图片资产画布。
 *
 * 图片链路已真机打通（grok-imagine-image-lite），视频仍被渠道卡着，所以这条流程
 * 只铺图片节点：角色三视图 → 表情/服装变体 → 场景底图，全部带提示词，选中即出图。
 *
 * 图片能力分层（与 LibTV 对齐，后续 toolbar/Composer 的 SSoT）：
 * - 生成数量（1/2/4 张独立图）走 Composer 设置弹窗的 count —— 不是九宫格。
 * - 「网格图」（三视图/表情包/服装）是 n=1 的单张排版图，提示词里声明网格布局；
 *   表情用 3×2，标准九宫格是 3×3。
 * - 「宫格切分」（把一张网格图裁回 N 张小图）是纯 canvas 算法，非 AI，后置实现。
 *
 * 官方 demo 五链路覆盖：
 * - 文生图：设定文本 → 三视图/表情/服装（纯提示词）；
 * - 图生图：三视图 → 主视觉的参考边（resolveEditSources 取源图资产）；
 * - 图片编辑：生成后节点工具条 高清/变体（config.sourceAssetIds 走 edit）；
 * - 多图：主视觉 count=4（config.imageCount 预填 Composer）；
 * - 打组运行：框选全部 → 多选栏「运行」一键提交（run-selection-generation）。
 */

import {
  WORKFLOW_SCHEMA_VERSION,
  buildEdge,
  createNodeFromTemplate,
  createStableWorkflowId,
  createSystemNode,
  type WorkflowDocument,
  type WorkflowNodeId,
  type WorkflowNode,
} from "./workflow-model";

export type ImageAssetPreset = {
  id: string;
  title: string;
  description: string;
  /** 主提示词：角色或场景的一句话设定 */
  prompt: string;
};

/** 首页露出的官方示例（人物资产图为第一条，可后续追加场景/道具）。 */
export const IMAGE_ASSET_PRESETS: ImageAssetPreset[] = [
  {
    id: "character-portrait",
    title: "人物资产图",
    description: "角色设定 → 三视图 + 表情 + 服装，全流程出图",
    prompt: "一位 25 岁的都市悬疑女主角，黑色短发微卷，眼神锐利，米色风衣，随身带一台老式胶片相机",
  },
  {
    id: "scene-board",
    title: "场景资产图",
    description: "场景设定 → 主场景 + 氛围变体 + 细节特写",
    prompt: "雨夜的东京后巷，霓虹灯牌倒映在湿漉漉的地面上，远处便利店亮着暖光",
  },
];

const now = "2026-08-19T00:00:00.000Z";

export function buildImageAssetWorkflow(preset: ImageAssetPreset, projectId?: string): WorkflowDocument {
  const seed = `image-assets|${preset.id}|${preset.prompt}`;
  const startNode = createSystemNode("start", { x: 240, y: 240 }, createStableWorkflowId("node", seed, "start"));

  // 文本节点 = 生图设定源（用户模型：文本放关键内容，即后续生图的提示词）。
  const settingsTextNode = createNodeFromTemplate(
    "text",
    { x: 420, y: 200 },
    {
      title: "人物设定（生图提示词）",
      summary: `生图设定：${preset.prompt.slice(0, 42)}`,
      detail: preset.prompt,
      tags: ["生图设定"],
      config: { sourcePrompt: preset.prompt },
      content: { kind: "text", body: preset.prompt },
    },
    createStableWorkflowId("node", seed, "settings-text"),
  );

  const threeView = imageNode(
    seed, "three-view",
    { x: 760, y: 60 },
    "三视图（单张 1×3 排版）",
    `${preset.prompt}，角色三视图设定图，单个画面内三个视角全身像并排：正面、侧面、背面，统一光源，干净的浅灰背景，角色设定稿风格`,
  );

  const expressions = imageNode(
    seed, "expressions",
    { x: 760, y: 470 },
    "表情网格图（3×2 六表情）",
    `${preset.prompt}，表情设定图，单个 3×2 网格画面，六个头肩像一格一表情：平静、微笑、惊讶、愤怒、悲伤、沉思，统一光源，干净的浅灰背景`,
  );

  const costume = imageNode(
    seed, "costume",
    { x: 1120, y: 60 },
    "服装网格图（1×3 三套）",
    `${preset.prompt}，服装设定图，单个画面内三套全身像并排：日常便装、正式礼服、行动装束，统一光源，干净的浅灰背景`,
  );

  // 多图链路（§四.10）：count=4 一次出四方案，节点折叠主图 +「4张」徽章展开挑选。
  const heroShot = imageNode(
    seed, "hero-shot",
    { x: 1120, y: 470 },
    "主视觉定稿（多方案 4 张）",
    `${preset.prompt}，单人主视觉海报，电影感构图，浅景深，柔和的伦勃朗光，半身像，画面质感细腻`,
    { imageCount: 4 },
  );

  const nodes: WorkflowNode[] = [startNode, settingsTextNode, threeView, expressions, costume, heroShot];
  const edges = [
    edge(seed, settingsTextNode.id, threeView.id, "提示词", "生图设定来源"),
    edge(seed, settingsTextNode.id, expressions.id, "提示词", "生图设定来源"),
    edge(seed, settingsTextNode.id, costume.id, "提示词", "生图设定来源"),
    edge(seed, settingsTextNode.id, heroShot.id, "提示词", "生图设定来源"),
    edge(seed, threeView.id, heroShot.id, "参考", "图生图：以三视图为参考"),
  ];

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: projectId ?? createStableWorkflowId("workflow", seed),
    title: `AI 图片素材 · ${preset.title}`,
    prompt: preset.prompt,
    updatedAt: now,
    nodes,
    edges,
    textNodeSequence: 0,
  };
}

function imageNode(seed: string, key: string, position: { x: number; y: number }, title: string, prompt: string, configExtra: Record<string, unknown> = {}): WorkflowNode {
  const node = createNodeFromTemplate(
    "image",
    position,
    {
      title,
      summary: "已带提示词，选中节点即可生成。",
      detail: prompt,
      tags: ["图片资产"],
      config: { sourcePrompt: prompt, assetFlow: true, ...configExtra },
    },
    createStableWorkflowId("node", seed, key),
  );
  // Composer 预填读 content.prompt（getComposerPrompt）；不写则模板节点打开是空的。
  return { ...node, content: { kind: "image", prompt } };
}

function edge(seed: string, source: WorkflowNodeId, target: WorkflowNodeId, label: string, note: string) {
  return buildEdge(
    source,
    target,
    "reference",
    label,
    note,
    createStableWorkflowId("edge", seed, `${source}-${target}`),
  );
}
