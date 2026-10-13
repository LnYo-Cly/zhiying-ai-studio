import type { ComponentType } from "react";

import type { WorkflowNodeKind } from "@/lib/zhiying/workflow-types";
import type { WorkflowNodeLeafProps } from "../workflow-node-preview";
import { ChartNodeLeaf } from "./display/chart-node-leaf";
import { HtmlNodeLeaf } from "./display/html-node-leaf";
import { MarkdownNodeLeaf } from "./display/markdown-node-leaf";
import { SvgNodeLeaf } from "./display/svg-node-leaf";
import { DrawingNodeLeaf } from "./drawing/drawing-node-leaf";
import { FrameNodeLeaf } from "./frame/frame-node-leaf";
import { ColorgradeNodeLeaf } from "./image/colorgrade-node-leaf";
import { CompareNodeLeaf } from "./image/compare-node-leaf";
import { PanoramaNodeLeaf } from "./image/panorama-node-leaf";
import { MediaConversionNode } from "./media/media-conversion-node";
import { BatchTableNodeLeaf } from "./script-batch/batch-table-node-leaf";
import { ScriptNodeLeaf } from "./script-board/script-node-leaf";
import { ConfigNodeLeaf } from "./skill-config/config-node-leaf";
import { SkillNodeLeaf } from "./skill-config/skill-node-leaf";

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
