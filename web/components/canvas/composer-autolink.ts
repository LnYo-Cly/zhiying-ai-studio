/**
 * AutoLink 的 TipTap 适配层：把 autolink.ts 的文本命中转成真正的 Mention 节点。
 *
 * 为什么不在纯文本上改写再回灌：mention 是 atom 节点，doc 位置和
 * getText() 偏移不等价；逐 text node 处理天然跳过既有 mention（atom 不在
 * text 分支里），也避免手写两套位置映射。
 */
import type { Editor } from "@tiptap/react";

import {
  autolinkTokenLabel,
  findAutolinkMatchAtCursor,
  scanAutolink,
  type AutolinkHit,
  type AutolinkReference,
} from "@/lib/zhiying/autolink";

export interface ComposerAutolinkHit {
  hit: AutolinkHit;
  /** 命中区间在文档中的起止位置（替换用）。 */
  from: number;
  to: number;
}

function mentionAttrs(reference: AutolinkReference) {
  return {
    id: reference.id,
    label: autolinkTokenLabel(reference),
    kind: reference.kind,
    nodeId: reference.nodeId,
    assetId: reference.assetId,
  };
}

/** 收集文档中所有可转换命中（已存在的 mention 节点天然不扫）。 */
export function collectAutolinkTargets(editor: Editor, references: AutolinkReference[]): ComposerAutolinkHit[] {
  const found: ComposerAutolinkHit[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const { hits } = scanAutolink(node.text, references);
    for (const hit of hits) {
      found.push({ hit, from: pos + hit.start, to: pos + hit.end });
    }
    return false;
  });
  return found;
}

/** 一键全文引用：把全部唯一命中替换为 mention 节点，返回转换数。 */
export function applyAutolinkAll(editor: Editor, references: AutolinkReference[]): number {
  const targets = collectAutolinkTargets(editor, references);
  if (!targets.length) return 0;
  const mentionType = editor.schema.nodes.mention;
  if (!mentionType) return 0;
  const { tr } = editor.state;
  const sorted = [...targets].sort((a, b) => b.from - a.from);
  for (const target of sorted) {
    const nextChar = editor.state.doc.textBetween(target.to, target.to + 1, undefined, "");
    const node = mentionType.create(mentionAttrs(target.hit.reference));
    tr.replaceWith(target.from, target.to, node);
    if (nextChar && !/[\s,.!?;:，。！？；：、)\]}】）（]/u.test(nextChar)) {
      tr.insertText(" ", target.from + node.nodeSize);
    }
  }
  editor.view.dispatch(tr);
  return sorted.length;
}

export interface ComposerAutolinkHint {
  hit: AutolinkHit;
  /** 命中文本的起点文档位置（紧贴在光标前的同一 text node 内）。 */
  from: number;
}

/**
 * 光标处 hint：光标前文本若以唯一别名收尾，返回可转换命中。
 * 命中终点 = 光标位，起点 = $from.pos - matched.length（同 text node 内）。
 */
export function autolinkHintAtCursor(editor: Editor, references: AutolinkReference[]): ComposerAutolinkHint | null {
  const { $from } = editor.state.selection;
  if (!$from.parent.isTextblock) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
  const hit = findAutolinkMatchAtCursor(before, before.length, references);
  if (!hit) return null;
  const from = $from.pos - hit.matched.length;
  // 命中必须落在纯文本上：起点处若是 mention 节点就放弃。
  if (editor.state.doc.nodeAt(from)?.type.name === "mention") return null;
  return { hit, from };
}

/** 转换光标处的单个命中为 mention 节点（区间 = [hint.from, 当前光标]）。 */
export function applyAutolinkAtCursor(editor: Editor, hint: ComposerAutolinkHint) {
  const mentionType = editor.schema.nodes.mention;
  if (!mentionType) return;
  const node = mentionType.create(mentionAttrs(hint.hit.reference));
  editor.view.dispatch(editor.state.tr.replaceWith(hint.from, editor.state.selection.$from.pos, node));
}
