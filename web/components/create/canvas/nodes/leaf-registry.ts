import dynamic from "next/dynamic";
import type { ComponentType } from "react";

import type { WorkflowNodeKind } from "@/lib/zhiying/workflow-types";
import type { WorkflowNodeLeafProps } from "../workflow-node-preview";

// 叶子一律走动态边界：/canvas 首编译不再静态拉入整个节点系统（各 leaf 组件树 +
// recharts / streamdown 链 / mediabunny 等「点开才用」的重库），对应 kind 首次
// 渲染时才拉 chunk；登记语义不变，本表仍是唯一登记点。
const BatchTableNodeLeaf = dynamic(
  () => import("./script-batch/batch-table-node-leaf").then((module) => module.BatchTableNodeLeaf),
  { ssr: false },
);
const ChartNodeLeaf = dynamic(
  () => import("./display/chart-node-leaf").then((module) => module.ChartNodeLeaf),
  { ssr: false },
);
const ColorgradeNodeLeaf = dynamic(
  () => import("./image/colorgrade-node-leaf").then((module) => module.ColorgradeNodeLeaf),
  { ssr: false },
);
const CompareNodeLeaf = dynamic(
  () => import("./image/compare-node-leaf").then((module) => module.CompareNodeLeaf),
  { ssr: false },
);
const ConfigNodeLeaf = dynamic(
  () => import("./skill-config/config-node-leaf").then((module) => module.ConfigNodeLeaf),
  { ssr: false },
);
const DrawingNodeLeaf = dynamic(
  () => import("./drawing/drawing-node-leaf").then((module) => module.DrawingNodeLeaf),
  { ssr: false },
);
const FrameNodeLeaf = dynamic<WorkflowNodeLeafProps>(
  () => import("./frame/frame-node-leaf").then((module) => module.FrameNodeLeaf),
  { ssr: false },
);
const HtmlNodeLeaf = dynamic(
  () => import("./display/html-node-leaf").then((module) => module.HtmlNodeLeaf),
  { ssr: false },
);
const MarkdownNodeLeaf = dynamic(
  () => import("./display/markdown-node-leaf").then((module) => module.MarkdownNodeLeaf),
  { ssr: false },
);
const MediaConversionNode = dynamic(
  () => import("./media/media-conversion-node").then((module) => module.MediaConversionNode),
  { ssr: false },
);
const PanoramaNodeLeaf = dynamic(
  () => import("./image/panorama-node-leaf").then((module) => module.PanoramaNodeLeaf),
  { ssr: false },
);
const ScriptNodeLeaf = dynamic(
  () => import("./script-board/script-node-leaf").then((module) => module.ScriptNodeLeaf),
  { ssr: false },
);
const SkillNodeLeaf = dynamic(
  () => import("./skill-config/skill-node-leaf").then((module) => module.SkillNodeLeaf),
  { ssr: false },
);
const SvgNodeLeaf = dynamic(
  () => import("./display/svg-node-leaf").then((module) => module.SvgNodeLeaf),
  { ssr: false },
)

/**
 * 新 kind 的叶子渲染登记表（整合任务收口，唯一登记点）。
 *
 * 各节点批次只实现自有 nodes/ 目录下的叶子组件；登记集中在此，避免多个批次
 * 并写 workflow-node-preview.tsx。未登记的 kind 仍落 UnimplementedNodePreview
 * 兜底（类型名 + 未实现提示），不抛错、不空白。
 *
 * art-critique 暂无叶子：审美批改需要视觉分析服务能力，本轮未接入，已在
 * 能力行中保持不可建（见 node-capability-registry.ts），因此不会以半成品形态
 * 出现在菜单里。
 */
export const workflowNodeLeafRenderers: Partial<Record<WorkflowNodeKind, ComponentType<WorkflowNodeLeafProps>>> = {
  "batch-table": BatchTableNodeLeaf,
  chart: ChartNodeLeaf,
  colorgrade: ColorgradeNodeLeaf,
  compare: CompareNodeLeaf,
  config: ConfigNodeLeaf,
  drawing: DrawingNodeLeaf,
  frame: FrameNodeLeaf,
  html: HtmlNodeLeaf,
  markdown: MarkdownNodeLeaf,
  "media-conversion": MediaConversionNode,
  panorama: PanoramaNodeLeaf,
  script: ScriptNodeLeaf,
  skill: SkillNodeLeaf,
  svg: SvgNodeLeaf,
};
