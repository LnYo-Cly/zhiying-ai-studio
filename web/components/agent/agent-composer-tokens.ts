/**
 * Agent 输入区行内 token——复用 canvas 的 TipTap Mention 节点（同一能力单实现）。
 *
 * mention / 附件 / Skill / 上传占位都是 doc 里的 Mention 节点，与文字同一条
 * 编辑流（整体选中/删除）；doc 即单一事实源，提交时从这里派生载荷：
 * - text = editor.getText()：mention 角色序列化为 @label，其余角色不进文本；
 * - attachments = attachment 角色 token → 结构化附件（契约 §2.4）；
 * - skills 由 sessionSkills 状态上行，doc token 只是它的行内投影。
 */

import { mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { ComposerMention, escapeHtml, type ComposerMentionClass } from "@/components/canvas/composer-mention-extension";
import { createSuggestionList } from "@/components/canvas/composer-rich-input-chrome";
import type { SuggestionItem } from "@/components/canvas/composer-suggestion-list";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import type { AgentMentionItem } from "./agent-panel-types";

export type AgentTokenRole = "mention" | "attachment" | "skill" | "pending";

export interface AgentComposerToken {
  id: string;
  label: string;
  kind: string;
  role: AgentTokenRole;
  nodeId?: string;
  assetId?: string;
  /** 来源色（@ 面板行同色系）；缺省中性，由 --mention-color 着色。 */
  color?: string | null;
}

export function mentionToken(item: AgentMentionItem): AgentComposerToken {
  return { id: item.id, label: item.label, kind: item.kind, role: "mention", color: item.color };
}

export function skillToken(skill: { id: string; name: string }): AgentComposerToken {
  return { id: `skill:${skill.id}`, label: skill.name || skill.id, kind: "Skill", role: "skill" };
}

/** 附件 token id 前缀化，避免与画布 mention id 撞 dedupe。 */
export function attachmentToken(attachment: AgentSendAttachment, label?: string): AgentComposerToken {
  const id = attachment.assetId ?? attachment.nodeId ?? "";
  return {
    id: `attachment:${attachment.kind}:${id}`,
    label: label ?? attachment.label ?? id,
    kind: attachment.kind === "asset" ? "资产引用" : "节点引用",
    role: "attachment",
    assetId: attachment.assetId,
    nodeId: attachment.nodeId,
  };
}

export function pendingUploadToken(seq: number): AgentComposerToken {
  return { id: `pending-upload:${seq}`, label: "图片上传中…", kind: "附件", role: "pending" };
}

export function resolveAttachmentLabel(
  attachment: AgentSendAttachment,
  mentionItems: AgentMentionItem[],
  attachableNode: { id: string; label: string } | null | undefined,
): string {
  const id = attachment.assetId ?? attachment.nodeId ?? "";
  const nodeLabel = attachableNode && attachableNode.id === attachment.nodeId ? attachableNode.label : id;
  return attachment.label ?? mentionItems.find((item) => item.id === id)?.label ?? nodeLabel;
}

// label 是本地展示名（留在 token 上），契约 §2.4 上行只带 kind/id——与
// use-agent-session 的 strip 行为一致，这里直接不产出 label。
function tokenToAttachment(token: AgentComposerToken): AgentSendAttachment | null {
  if (token.role !== "attachment") return null;
  if (token.assetId) return { kind: "asset", assetId: token.assetId };
  if (token.nodeId) return { kind: "node", nodeId: token.nodeId };
  return null;
}

/** doc 内全部 token（mention 节点），按文档顺序。 */
export function collectDocTokens(editor: Editor): AgentComposerToken[] {
  const tokens: AgentComposerToken[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name !== "mention") return;
    const attrs = node.attrs;
    tokens.push({
      id: String(attrs.id ?? ""),
      label: String(attrs.label ?? attrs.id ?? ""),
      kind: String(attrs.kind ?? ""),
      role: (attrs.tokenRole || "mention") as AgentTokenRole,
      nodeId: attrs.nodeId ?? undefined,
      assetId: attrs.assetId ?? undefined,
    });
  });
  return tokens;
}

/** 提交快照：text + 非 skill token 清单 + 结构化附件。 */
export function composerSnapshot(editor: Editor): {
  text: string;
  tokens: AgentComposerToken[];
  attachments: AgentSendAttachment[];
} {
  const tokens = collectDocTokens(editor).filter((token) => token.role === "mention" || token.role === "attachment");
  return {
    text: editor.getText(),
    tokens,
    attachments: tokens.map(tokenToAttachment).filter((item): item is AgentSendAttachment => item !== null),
  };
}

/** token → Mention 节点 attrs（注册的属性名是 tokenRole，不是 role）。 */
function toMentionAttrs(token: AgentComposerToken): Record<string, unknown> {
  return {
    id: token.id,
    label: token.label,
    kind: token.kind,
    tokenRole: token.role,
    nodeId: token.nodeId,
    assetId: token.assetId,
    color: token.color,
  };
}

function tokenSpan(token: AgentComposerToken): string {
  const extra = token.role === "mention" ? "" : ` data-token-role="${token.role}"`;
  const nodeId = token.nodeId ? ` data-node-id="${escapeHtml(token.nodeId)}"` : "";
  const assetId = token.assetId ? ` data-asset-id="${escapeHtml(token.assetId)}"` : "";
  const color = token.color
    ? ` data-mention-color="${escapeHtml(token.color)}" style="--mention-color: ${escapeHtml(token.color)}"`
    : "";
  return `<span data-type="mention" class="composer-mention" data-id="${escapeHtml(token.id)}" data-label="${escapeHtml(token.label)}" data-kind="${escapeHtml(token.kind)}"${extra}${nodeId}${assetId}${color}></span>`;
}

/** 草稿重建：纯文本 + 行内 token（跟在文本之后）。 */
export function buildAgentDraftHtml(text: string, tokens: AgentComposerToken[]): string {
  const body = `${escapeHtml(text).replace(/\n/g, "<br>")}${tokens.map(tokenSpan).join("")}`;
  return `<p>${body}</p>`;
}

/** 文末补插 token（外部注入：预置 mention / 引用节点 / 上传完成）；同 id 去重。 */
export function insertTokensAtEnd(editor: Editor, tokens: AgentComposerToken[]) {
  const present = new Set(collectDocTokens(editor).map((token) => token.id));
  const missing = tokens.filter((token) => !present.has(token.id));
  if (!missing.length) return;
  const end = Math.max(0, editor.state.doc.content.size - 1);
  const lastChar = end > 0 ? editor.state.doc.textBetween(end - 1, end) : "";
  const content: Record<string, unknown>[] = [];
  missing.forEach((token, index) => {
    if ((index === 0 && lastChar && !/\s/.test(lastChar)) || index > 0) content.push({ type: "text", text: " " });
    content.push({ type: "mention", attrs: toMentionAttrs(token) });
  });
  content.push({ type: "text", text: " " });
  editor.chain().insertContentAt(end, content as never).run();
}

/** 按 token id 删除（descending 位置保证旧坐标有效）。 */
export function removeTokensById(editor: Editor, ids: string[]) {
  const wanted = new Set(ids);
  const ranges: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "mention" && wanted.has(String(node.attrs.id))) {
      ranges.push({ from: pos, to: pos + node.nodeSize });
    }
  });
  if (!ranges.length) return;
  const { tr } = editor.state;
  for (const range of ranges.sort((a, b) => b.from - a.from)) tr.delete(range.from, range.to);
  editor.view.dispatch(tr);
}

/** 句尾 `/词`、`、词` 触发串：命中则整段删除（选中技能后/取消时清掉）。 */
export function deleteTailSlashQuery(editor: Editor): boolean {
  const { doc } = editor.state;
  let lastText: { pos: number; size: number; text: string } | null = null;
  doc.descendants((node, pos) => {
    if (node.isText && node.text) lastText = { pos, size: node.nodeSize, text: node.text };
    return true;
  });
  if (!lastText) return false;
  const tail: { pos: number; size: number; text: string } = lastText;
  const match = tail.text.match(/[/、]([^\s/、]*)$/);
  if (!match || match.index === undefined) return false;
  const start = match.index;
  // `/` 前必须是空白或文本起点（含「紧跟在 token 后不算触发」的边界检查）。
  const boundary = start > 0
    ? /\s/.test(tail.text[start - 1]!)
    : (() => {
        const before = doc.resolve(tail.pos).nodeBefore;
        return !before || (before.isText ? /\s/.test(before.text!.slice(-1)) : false);
      })();
  if (!boundary) return false;
  return editor.chain().deleteRange({ from: tail.pos + start, to: tail.pos + tail.size }).run();
}

/**
 * Agent 面板 Mention 扩展：复用 createSuggestionList 弹层（↑↓/Enter 由列表处理），
 * Escape 删除 @query 文本（旧行为是清掉尾段触发串，不只是关弹层）。
 */
export function createAgentMentionExtension(
  items: () => AgentMentionItem[],
  onOpenChange: (open: boolean) => void,
): ReturnType<typeof ComposerMention.configure> {
  return ComposerMention.configure({
    HTMLAttributes: { class: "composer-mention" },
    // 只有 mention 角色进文本载荷；attachment/skill/pending 是结构化上行，文本里不占位。
    renderText: ({ node }) =>
      !node.attrs.tokenRole || node.attrs.tokenRole === "mention" ? `@${node.attrs.label ?? node.attrs.id}` : "",
    renderHTML: ({ options, node, suggestion }) => {
      const role = node.attrs.tokenRole as string;
      const label = `${suggestion?.char ?? "@"}${node.attrs.label ?? node.attrs.id}`;
      const text = role && role !== "mention" && node.attrs.kind ? `${label}·${node.attrs.kind}` : label;
      return ["span", mergeAttributes(options.HTMLAttributes), text];
    },
    suggestion: {
      char: "@",
      // 中文提示词后直接跟 @ 也要触发（默认仅空格/行首，对中文输入不友好）。
      allowedPrefixes: null,
      items: ({ editor }: { editor: Editor }) => {
        // 宿主只排除已在 doc 里的 token；查询过滤与分组计数归共享面板（与画布宿主同口径，
        // 否则面板搜索框只会在被截断的候选集里过滤、计数也显示截断值）。
        const present = new Set(collectDocTokens(editor).map((token) => token.id));
        return items()
          .filter((item) => !present.has(item.id))
          // source（画布节点/资产/参数/生成物）即共享面板的分组与取色键，接到 refClass 上。
          .map((item) => ({ ...item, refClass: item.source as ComposerMentionClass | undefined })) as unknown as SuggestionItem[];
      },
      command: ({ editor, range, props }: { editor: Editor; range: { from: number; to: number }; props: any }) => {
        // doc 已有同 id token → 仅吞掉 @query，不再重复插节点。
        const exists = collectDocTokens(editor).some((token) => token.id === props.id);
        const chain = editor.chain().focus().deleteRange(range);
        if (!exists) chain.insertContent({ type: "mention", attrs: toMentionAttrs(mentionToken(props as AgentMentionItem)) });
        chain.run();
      },
      render: () => {
        let component: ReturnType<typeof createSuggestionList> | null = null;
        type RenderProps = {
          items: SuggestionItem[];
          command: (item: SuggestionItem) => void;
          clientRect?: () => DOMRect | null;
          query: string;
        };
        const hostProps = (props: RenderProps) => ({
          items: props.items,
          command: props.command,
          clientRect: props.clientRect ?? null,
          query: props.query,
        });
        return {
          onStart: (props: RenderProps) => {
            component = createSuggestionList(hostProps(props));
            onOpenChange(true);
          },
          onUpdate: (props: RenderProps) => {
            // 面板常驻：原位 update（整树重建会丢面板搜索框焦点），与画布宿主同一口径。
            component?.update(hostProps(props));
          },
          onKeyDown: (props: { view: EditorView; event: KeyboardEvent; range: { from: number; to: number } }) => {
            // IME 组词中的按键不属于导航/取消（与画布宿主同款守卫）：组词中按 Esc 不得删草稿尾。
            if (props.event.isComposing || props.event.keyCode === 229) return false;
            if (props.event.key === "Escape") {
              props.view.dispatch(props.view.state.tr.delete(props.range.from, props.range.to));
              return true;
            }
            return component?.ref.current?.onKeyDown(props) ?? false;
          },
          onExit: () => {
            component?.destroy();
            component = null;
            onOpenChange(false);
          },
        } as never;
      },
    },
  });
}
