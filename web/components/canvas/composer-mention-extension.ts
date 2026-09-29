/**
 * TipTap Mention 扩展配置——Composer 富文本引用的「真 A+B」核心。
 *
 * A：@token 内嵌在 prompt 文本里（模型可见）
 * B：上方 chip 卡片同步管理（一键移除/类型色）
 *
 * 单一事实源：TipTap 文档里的 Mention 节点。
 * chip 栏是派生视图（从 doc 读取），删除 chip = 删除 doc 里的节点。
 * 提交时：prompt = editor.getText()（含 @label），refs = 从 doc 提取的 Mention 节点。
 */

import Mention from "@tiptap/extension-mention";
import type { MentionOptions } from "@tiptap/extension-mention";

export interface ComposerMentionItem {
  id: string;
  label: string;
  kind: string;
  /** 节点引用 or 资产引用 */
  nodeId?: string;
  assetId?: string;
  previewUrl?: string;
}

/** 类型色 token（chip 与 inline 共用）——语义 accent 变量，深浅主题同源。 */
export const MENTION_KIND_COLORS: Record<string, string> = {
  text: "border-accent-info/30 bg-accent-info/10 text-accent-info",
  image: "border-accent-warning/30 bg-accent-warning/10 text-accent-warning",
  video: "border-accent-danger/30 bg-accent-danger/10 text-accent-danger",
  audio: "border-accent-success/30 bg-accent-success/10 text-accent-success",
  character: "border-accent-info/30 bg-accent-info/10 text-accent-info",
};

export function mentionChipClass(kind: string): string {
  return MENTION_KIND_COLORS[kind] ?? "border-line bg-surface-card text-ink-muted";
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
