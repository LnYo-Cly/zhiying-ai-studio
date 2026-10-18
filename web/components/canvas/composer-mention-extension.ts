/**
 * TipTap Mention 扩展配置——Composer 富文本引用的「真 A+B」核心。
 *
 * A：@token 内嵌在 prompt 文本里（模型可见）
 * B：上方 chip 卡片同步管理（一键移除/中性样式）
 *
 * 单一事实源：TipTap 文档里的 Mention 节点。
 * chip 栏是派生视图（从 doc 读取），删除 chip = 删除 doc 里的节点。
 * 提交时：prompt = editor.getText()（含 @label），refs = 从 doc 提取的 Mention 节点。
 */

import Mention from "@tiptap/extension-mention";
import type { MentionOptions } from "@tiptap/extension-mention";
import type { Editor } from "@tiptap/react";

import { commandSourceColor } from "./composer-command-menu";

/** W2b @四类引用：节点/资产/参数预设/节点生成产物，复用 #132 token/chip 语法。 */
export type ComposerMentionClass = "node" | "asset" | "param" | "output";

/** 参数预设 ref：key 定位 Composer 设置字段，value 是要写入的值。 */
export type ComposerParamKey = "ratio" | "resolution" | "quality" | "count" | "duration" | "genType" | "audio" | "model";
export interface ComposerParamRef {
  key: ComposerParamKey;
  value: string;
}

/** 生成物 ref：指向某节点 content 上的第 index 个生成产物。 */
export interface ComposerOutputRef {
  nodeId: string;
  index: number;
  assetId?: string;
}

export interface ComposerMentionItem {
  id: string;
  label: string;
  kind: string;
  /** 节点引用 or 资产引用 */
  nodeId?: string;
  assetId?: string;
  previewUrl?: string;
  /** @ 面板行内描述（文本节点预览/资产备注）；不进 mention 节点 attrs。 */
  description?: string;
  /** @四类归属；空 = 兼容旧的 node/asset 双类形态。 */
  refClass?: ComposerMentionClass;
  param?: ComposerParamRef;
  output?: ComposerOutputRef;
  /** 参数折叠摘要行：默认只展示当前生效值，选中它展开/收起参数枚举（不产生 @token）。 */
  paramSummary?: boolean;
}

/** I 引用语法：一条入边对应一个行内 token。label = 类型内序号（图片1/文本1…）。 */
export interface ComposerEdgeToken {
  edgeId: string;
  nodeId: string;
  kind: string;
  label: string;
}

/**
 * Composer 专用 Mention：在 tiptap 自带 id/label 之上登记 kind/nodeId/edgeId/
 * assetId/stale，渲染成 data-* 供点击定位与失效样式命中。stale=true 表示
 * 对应入边已删除——只做删除线标记，不自动改写/删除用户文本（删除权归用户）。
 */
export const ComposerMention = Mention.extend({
  addOptions(): MentionOptions {
    // TipTap 默认 false：Backspace 删 token 时把触发符 "@" 当文本写回文档（本意是便于立刻重选）。
    // 本仓两个宿主的 token 都是结构化引用，留下 "@" 会混进提交文本（Agent 侧实测载荷变成
    // "@ 正文"）并重新弹开建议层，因此统一整块删除、不留触发符。
    return { ...(this.parent?.() as MentionOptions), deleteTriggerWithBackspace: true };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: "",
        renderHTML: (attrs) => (attrs.kind ? { "data-kind": attrs.kind } : {}),
        parseHTML: (el) => el.getAttribute("data-kind"),
      },
      nodeId: {
        default: null,
        renderHTML: (attrs) => (attrs.nodeId ? { "data-node-id": attrs.nodeId } : {}),
        parseHTML: (el) => el.getAttribute("data-node-id"),
      },
      edgeId: {
        default: null,
        renderHTML: (attrs) => (attrs.edgeId ? { "data-edge-id": attrs.edgeId } : {}),
        parseHTML: (el) => el.getAttribute("data-edge-id"),
      },
      assetId: {
        default: null,
        renderHTML: (attrs) => (attrs.assetId ? { "data-asset-id": attrs.assetId } : {}),
        parseHTML: (el) => el.getAttribute("data-asset-id"),
      },
      stale: {
        default: false,
        renderHTML: (attrs) => (attrs.stale ? { "data-stale": "true" } : {}),
        parseHTML: (el) => el.getAttribute("data-stale") === "true",
      },
      // Agent 面板用：token 语义角色（mention/attachment/skill/pending），
      // 让提交序列化能区分「文本载荷的 @引用」与「结构化上行的附件/技能」。
      tokenRole: {
        default: "",
        renderHTML: (attrs) => (attrs.tokenRole ? { "data-token-role": attrs.tokenRole } : {}),
        parseHTML: (el) => el.getAttribute("data-token-role"),
      },
      // 来源色：选中时随 item 写入，行内 chip 用 --mention-color 着色（与 @ 面板行同色系）。
      color: {
        default: null,
        renderHTML: (attrs) =>
          attrs.color ? { "data-mention-color": attrs.color, style: `--mention-color: ${attrs.color}` } : {},
        parseHTML: (el) => el.getAttribute("data-mention-color") ?? el.style.getPropertyValue("--mention-color") ?? null,
      },
    };
  },
});

/** 边 token 引用的都是画布节点 → 固定 node 来源色。 */
export const NODE_MENTION_COLOR = commandSourceColor("node");

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 失效 token 的可识别类型前缀（与 RESOURCE_TOKEN_LABELS + 历史文案对齐）。 */
const STALE_TOKEN_KINDS = "(?:图片|视频|音频|文本|成片|场景|素材)";

/**
 * 已存纯文本 prompt → 初始 TipTap HTML：
 * - 「@ + 在档 token label」重建为绑定 edgeId 的活 mention；
 * - 「@ + 类型词 + 数字」但对不上任何在档 token → 失效 mention（stale）。
 * 其余用户文字原样转义，不做任何改写。
 */
export function buildComposerInitialHtml(prompt: string, edgeTokens: ComposerEdgeToken[]): string {
  if (!prompt) return "<p></p>";
  const live = new Map(edgeTokens.map((token) => [token.label, token]));
  const liveAlt = [...live.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|");
  const pattern = `@(${liveAlt ? `${liveAlt}|` : ""}${STALE_TOKEN_KINDS}\\d+)(?!\\d)`;
  const re = new RegExp(pattern, "gu");
  let html = "";
  let last = 0;
  for (const match of prompt.matchAll(re)) {
    const index = match.index ?? 0;
    html += escapeHtml(prompt.slice(last, index)).replace(/\n/g, "<br>");
    const label = match[1]!;
    const token = live.get(label);
    if (token) {
      html += `<span data-type="mention" class="composer-mention" data-id="edge:${escapeHtml(token.edgeId)}" data-label="${escapeHtml(label)}" data-kind="${escapeHtml(token.kind)}" data-edge-id="${escapeHtml(token.edgeId)}" data-node-id="${escapeHtml(token.nodeId)}" data-mention-color="${NODE_MENTION_COLOR}"></span>`;
    } else {
      html += `<span data-type="mention" class="composer-mention" data-stale="true" data-id="stale:${escapeHtml(label)}" data-label="${escapeHtml(label)}"></span>`;
    }
    last = index + match[0].length;
  }
  html += escapeHtml(prompt.slice(last)).replace(/\n/g, "<br>");
  return `<p>${html}</p>`;
}

/**
 * 入边 → 行内 token 增量同步（不整文重建、不动用户文字）：
 * - 活边缺 mention → 文末补插「@图片N 」；
 * - 边已删 → 其 mention 标 stale（删除线）；
 * - 手选 mention（无 edgeId）但 nodeId 命中新边 → 绑定为活的边 token。
 */
export function syncComposerEdgeTokens(editor: Editor, edgeTokens: ComposerEdgeToken[]) {
  const live = new Map(edgeTokens.map((token) => [token.edgeId, token]));
  const bound = new Set<string>();
  const updates: { pos: number; attrs: Record<string, unknown> }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "mention") return;
    const edgeId = typeof node.attrs.edgeId === "string" ? node.attrs.edgeId : null;
    if (edgeId) {
      const token = live.get(edgeId);
      if (!token) {
        if (!node.attrs.stale) updates.push({ pos, attrs: { stale: true } });
        return;
      }
      bound.add(edgeId);
      const attrs: Record<string, unknown> = {};
      if (node.attrs.stale) attrs.stale = false;
      if (node.attrs.label !== token.label) attrs.label = token.label;
      if (node.attrs.kind !== token.kind) attrs.kind = token.kind;
      if (node.attrs.color !== NODE_MENTION_COLOR) attrs.color = NODE_MENTION_COLOR;
      if (Object.keys(attrs).length) updates.push({ pos, attrs });
      return;
    }
    const nodeId = typeof node.attrs.nodeId === "string" ? node.attrs.nodeId : null;
    const token = nodeId ? edgeTokens.find((candidate) => candidate.nodeId === nodeId && !bound.has(candidate.edgeId)) : undefined;
    if (token) {
      bound.add(token.edgeId);
      updates.push({ pos, attrs: { edgeId: token.edgeId, label: token.label, kind: token.kind, stale: false, color: NODE_MENTION_COLOR } });
    }
  });
  const missing = edgeTokens.filter((token) => !bound.has(token.edgeId));
  if (!updates.length && !missing.length) return;
  const chain = editor.chain();
  for (const update of updates) {
    for (const [key, value] of Object.entries(update.attrs)) {
      chain.command(({ tr }) => {
        tr.setNodeAttribute(update.pos, key, value);
        return true;
      });
    }
  }
  if (missing.length) {
    const end = Math.max(0, editor.state.doc.content.size - 1);
    const lastChar = end > 0 ? editor.state.doc.textBetween(end - 1, end) : "";
    const content: Record<string, unknown>[] = [];
    missing.forEach((token, index) => {
      if ((index === 0 && lastChar && !/\s/.test(lastChar)) || index > 0) content.push({ type: "text", text: " " });
      content.push({
        type: "mention",
        attrs: { id: `edge:${token.edgeId}`, label: token.label, kind: token.kind, edgeId: token.edgeId, nodeId: token.nodeId, color: NODE_MENTION_COLOR },
      });
    });
    content.push({ type: "text", text: " " });
    chain.insertContentAt(end, content as never);
  }
  chain.run();
}

export function mentionChipClass(): string {
  return "border-line bg-surface-card text-ink-muted";
}

/**
 * 配置 Mention 扩展。
 * suggestion 回调由调用方注入（items 数据源 = 画布节点 + 个人素材）。
 */
export function configureComposerMention(
  items: () => ComposerMentionItem[],
  onSelect: (item: ComposerMentionItem) => void,
): ReturnType<typeof Mention.configure> {
  return Mention.configure({
    HTMLAttributes: {
      class: "composer-mention",
    },
    renderText({ node }) {
      return `@${node.attrs.label ?? node.attrs.id}`;
    },
    suggestion: {
      char: "@",
      items: ({ query }: { query: string }) => {
        const q = query.toLowerCase();
        return items()
          .filter((item) => item.label.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q))
          .slice(0, 8);
      },
      command: ({ editor, range, props }: { editor: any; range: any; props: any }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertContent({ type: Mention.name, attrs: props })
          .run();
        if (props && typeof props === "object" && "id" in props) {
          onSelect(props as ComposerMentionItem);
        }
      },
      allow: () => true,
    },
  } satisfies Partial<MentionOptions>);
}
