import { nodeCapability, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { NodeTaskBusinessKind } from "@/lib/zhiying/studio-agent/node-task-client";

/**
 * 节点任务条（NodeTaskComposer）的 kind 元数据：业务域名、占位、提交文案、
 * 工作台入口、起手预设。与媒体生成 Composer 分属两条业务线——这里提交的
 * 是「节点业务任务」（剪辑/导演），不是生成参数表单。
 */

export interface NodeTaskPreset {
  label: string;
  prompt: string;
}

export interface NodeTaskMeta {
  /** 业务域名（header 展示）：「剪辑任务」「导演任务」。 */
  taskLabel: string;
  placeholder: string;
  submitLabel: string;
  /** header 工作台入口；undefined = 该 kind 无独立工作台。 */
  workspaceLabel?: string;
  presets: NodeTaskPreset[];
}

export const NODE_TASK_META: Record<NodeTaskBusinessKind, NodeTaskMeta> = {
  "smart-clip": {
    taskLabel: "剪辑任务",
    placeholder: "描述成片风格、节奏、素材顺序或转场要求…",
    submitLabel: "提交剪辑任务",
    workspaceLabel: "打开剪辑工作台",
    presets: [
      { label: "顺序成片", prompt: "按输入顺序把素材拼成一条成片，保留原声" },
      { label: "节奏混剪", prompt: "按节奏点混剪输入素材，加干净利落的转场" },
    ],
  },
  director: {
    taskLabel: "导演任务",
    placeholder: "描述场景、站位、机位或要调整的 3D-BOX 内容…",
    submitLabel: "提交导演任务",
    workspaceLabel: "打开 3D-BOX",
    presets: [
      { label: "重排机位", prompt: "重新安排当前场景的机位与人物站位" },
      { label: "输出参考帧", prompt: "按当前机位拍一版构图参考帧，供下游使用" },
    ],
  },
};

/** 任务条宿主 kind：注册表 composer="task" 的节点（generating 态不挂 composer）。 */
export function isTaskComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  if (!node || node.status === "generating") return false;
  return nodeCapability(node.kind)?.composer === "task";
}
