import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import type { MentionItem, NodeRef } from "@/components/canvas/mention-input";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";

export interface VideoPanelProps {
  node: WorkflowNode;
  projectId: string;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
  upstreamDirectorVideo?: WorkflowNode["directorReferenceVideo"];
  /** LibTV1.5 素材职责：本节点入边参考卡（含已持久化 note 回显）。 */
  references?: ComposerReferenceCard[];
  /** 画布节点身份 → 归属资产身份（复用按它解析内容哈希）；无归属资产返回 undefined。 */
  assetIdOfNode?: (nodeId: string) => string | undefined;
}

export const VIDEO_MODELS = [
  { value: "agnes-video-2.5-flash", label: "Agnes Video 2.5 Flash" },
] as const;

export const DURATIONS = [4, 5, 8, 10] as const;
export const RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;
export const REF_TYPES = [
  { value: "none", label: "不使用" },
  { value: "first_frame", label: "首帧参考" },
  { value: "last_frame", label: "尾帧参考" },
  { value: "input_reference", label: "全能参考" },
] as const;

export const inputClass = "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";
export type VideoReference = NodeRef;
