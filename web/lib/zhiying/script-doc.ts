/**
 * 剧本文档（设定文档）纯函数层（LibTV 1.5 剧本链）：
 * - 文档持久化 = script 节点 content.screenplay.source 的 markdown 序列化
 *   （与 workflow-rich-text 的 TipTap JSON 互转共用，不引入新存储模型）。
 * - 大纲导航 = 文档顶层 heading 列表。
 * - 段选改写 / 就地确认的 agent 消息组装与回复跟踪。
 */

import type { JSONContent } from "@tiptap/core";
import type { AgentMessage } from "./agent-operation-model";
import type { RichTextDocument, ScriptNodeContentV2 } from "./workflow-types";
import { parseMarkdownToRichText, serializeRichTextMarkdown } from "./workflow-rich-text";

/** 设定文档固定分节（LibTV 实测大纲）：设定器 prompt 与编辑器「插入骨架」共用同一张表。 */
export const SCRIPT_DOC_SECTIONS = [
  "故事大纲",
  "概要设计",
  "故事简述",
  "核心看点",
  "世界观",
  "人物小传",
  "场景设计",
  "道具设计",
] as const;

/** prompt 里的分节指令片段（## 标题列表）。 */
export const SCRIPT_DOC_SECTIONS_HINT = SCRIPT_DOC_SECTIONS.map((section) => `## ${section}`).join("\n");

// ---- 文档持久化（screenplay.source ↔ TipTap JSON）----

/** script 节点的设定文档 markdown（缺省空串）。 */
export function docMarkdownOf(content: ScriptNodeContentV2): string {
  return content.screenplay?.source ?? "";
}

/** 回写设定文档 markdown，其余字段原样保留。 */
export function withDocMarkdown(content: ScriptNodeContentV2, source: string): ScriptNodeContentV2 {
  return { ...content, screenplay: { format: content.screenplay?.format ?? "plain", source } };
}

export function docMarkdownToRichText(markdown: string): RichTextDocument {
  return parseMarkdownToRichText(markdown);
}

export function richTextToDocMarkdown(document: JSONContent): string {
  return serializeRichTextMarkdown(document as RichTextDocument);
}

// ---- 大纲导航 ----

export interface DocHeading {
  /** 顶层块 index（编辑器侧据此对位 PM 位置）。 */
  index: number;
  level: number;
  text: string;
}

/** TipTap JSON 顶层 heading 列表（大纲导航数据源）。 */
export function listDocHeadings(document: JSONContent | undefined): DocHeading[] {
  const headings: DocHeading[] = [];
  (document?.content ?? []).forEach((node, index) => {
    if (node.type !== "heading") return;
    const text = (node.content ?? [])
      .map((child) => (child.type === "text" ? (child.text ?? "") : ""))
      .join("")
      .trim();
    if (text) headings.push({ index, level: Number(node.attrs?.level) || 2, text });
  });
  return headings;
}

/** 空文档骨架：固定分节各一个空标题。 */
export function buildDocSkeletonMarkdown(): string {
  return `${SCRIPT_DOC_SECTIONS_HINT}\n`;
}

// ---- Agent 消息组装（真实会话通道，见 ScriptAgentBridge）----

/** 设定器确认后的剧本参数 → 设定文档生成 prompt。 */
export function buildPresetDocPrompt(params: {
  genre: string;
  audience: string;
  protagonist: string;
  era: string;
  hooks: string;
  artStyle: string;
  episodes: number;
  fusionGenre?: string;
}): string {
  const rows = [
    ["题材", params.genre],
    ["目标受众", params.audience],
    ["角色设定", params.protagonist],
    ["时代背景", params.era],
    ["核心看点", params.hooks],
    ["画风", params.artStyle],
    ["集数", `${params.episodes} 集`],
    ...(params.fusionGenre ? [["融合题材", params.fusionGenre] as const] : []),
  ] as const;
  return [
    "从爆款短剧预设开始剧本原创。",
    ...rows.map(([label, value]) => `${label}：${value}`),
    "",
    `请产出这部短剧的剧本设定文档，markdown 格式，按以下二级标题分节：`,
    SCRIPT_DOC_SECTIONS_HINT,
  ].join("\n");
}

/** 「上传故事来改编」：原始故事文本 → 改编 prompt。 */
export function buildStoryAdaptPrompt(story: string): string {
  return [
    "把以下故事改编为短剧剧本设定文档。markdown 格式，按以下二级标题分节：",
    SCRIPT_DOC_SECTIONS_HINT,
    "",
    "原始故事：",
    story,
  ].join("\n");
}

/** 空文档「让 Agent 起草」入口：按固定分节起草设定文档。 */
export function buildDocSeedPrompt(title?: string): string {
  return [
    `帮我起草一部短剧的剧本设定文档${title?.trim() ? `（暂名「${title.trim()}」）` : ""}。markdown 格式，按以下二级标题分节：`,
    SCRIPT_DOC_SECTIONS_HINT,
    "各节给出可直接落地的草稿内容。",
  ].join("\n");
}

/** 「先调整大纲或人物」：整篇文档按反馈改写（保留分节结构）。 */
export function buildDocAdjustPrompt(feedback: string, docMarkdown: string): string {
  return [
    "按以下反馈调整剧本设定文档，输出更新后的完整文档（保留原有二级标题分节结构，markdown 格式）：",
    `反馈：${feedback}`,
    "",
    "当前文档：",
    docMarkdown,
  ].join("\n");
}

/** 「确认，开始写第 N 集剧本」：设定文档 → 分场剧本正文（场景头格式供 fountain 落场）。 */
export function buildEpisodePrompt(docMarkdown: string, episode = 1): string {
  return [
    `基于以下剧本设定文档，写第 ${episode} 集剧本正文。`,
    "每场以「INT./EXT. 地点 - 时间」场景头开头，场内写动作与对白；只输出本集正文，不要解释。",
    "",
    "设定文档：",
    docMarkdown,
  ].join("\n");
}

/** 段选改写（与全文重生成同一条 agent 会话，带段范围上下文）。 */
export function buildSectionRewritePrompt(input: {
  section?: string;
  selectedText: string;
  instruction?: string;
  docMarkdown?: string;
}): string {
  return [
    `改写以下剧本${input.section?.trim() ? `「${input.section.trim()}」分节中的` : "文档中的"}片段${input.instruction?.trim() ? `，要求：${input.instruction.trim()}` : ""}。只输出改写后的该片段文本，不要解释。`,
    "",
    "选中片段：",
    input.selectedText,
    ...(input.docMarkdown?.trim() ? ["", "所在文档（上下文参考）：", input.docMarkdown] : []),
  ].join("\n");
}

// ---- 就地确认卡：回复跟踪 ----

/** 段选改写待应用的选区（PM 位置 + 原文快照，应用前校验未被编辑漂移）。 */
export type DocPendingRequest = {
  kind: "doc" | "episode" | "section";
  /** 发送时消息栈长度——之后的 assistant 消息视为本次回复。 */
  baseline: number;
  /** kind === "section" 时的选区范围与原文。 */
  from?: number;
  to?: number;
  selectedText?: string;
};

/**
 * 文档编辑器的 Agent 桥：与画布 Agent 坞同一条会话（send = handleAgentSubmit）。
 * messages/liveText 供就地卡展示回复；locked 期间禁发。
 */
export interface ScriptAgentBridge {
  messages: AgentMessage[];
  locked: boolean;
  liveText?: string;
  send: (text: string) => void;
}

/** baseline 之后最近一条 assistant 消息（就地卡的「最新回复」）。 */
export function latestAssistantAfter(messages: AgentMessage[], baseline: number): AgentMessage | null {
  for (let i = messages.length - 1; i >= Math.max(0, baseline); i -= 1) {
    const message = messages[i];
    if (message.role === "assistant" && !message.error) return message;
  }
  return null;
}

/** assistant 消息纯文本（parts 拼接优先，同 agent-chat-body 的派生规则）。 */
export function assistantPlainText(message: AgentMessage): string {
  if (message.parts?.length) return message.parts.filter((part) => part.type === "text").map((part) => part.text ?? "").join("\n").trim();
  return message.text.trim();
}
