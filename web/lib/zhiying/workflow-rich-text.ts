import type { JSONContent } from "@tiptap/core";
import type { NodeContent, RichTextDocument, TextNodeContent } from "./workflow-types";

export const LEGACY_TEXT_PLACEHOLDER = "请编写内容，开始你的创作。";

const richTextBlockNodeTypes = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
]);

export const richTextNodeTypes = new Set([
  "doc",
  "text",
  "hardBreak",
  "horizontalRule",
  ...richTextBlockNodeTypes,
]);

export const richTextMarkTypes = new Set(["bold", "italic", "strike", "code", "highlight"]);

export function createRichTextDocument(body = ""): RichTextDocument {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  return {
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

export function getRichTextDocument(content: TextNodeContent | undefined): RichTextDocument {
  const document = content?.document ?? createRichTextDocument(content?.body ?? "");
  return isLegacyTextPlaceholder(extractRichTextPlainText(document)) ? createRichTextDocument() : document;
}

export function extractRichTextPlainText(document: JSONContent): string {
  let result = "";

  function visit(node: JSONContent) {
    if (node.type === "text" && typeof node.text === "string") {
      result += node.text;
      return;
    }
    if (node.type === "hardBreak") {
      result += "\n";
      return;
    }

    node.content?.forEach(visit);
    if (node.type && richTextBlockNodeTypes.has(node.type) && result && !result.endsWith("\n")) {
      result += "\n";
    }
  }

  visit(document);
  return result.replace(/\n{3,}/g, "\n\n").trim();
}

/** Serialize the persisted TipTap document without flattening its block structure. */
export function serializeRichTextMarkdown(document: RichTextDocument): string {
  const markdown = renderMarkdownBlocks(document.content ?? [], 0).trim();
  return markdown ? `${markdown}\n` : "";
}

function renderMarkdownBlocks(nodes: JSONContent[], depth: number): string {
  return nodes
    .map((node) => renderMarkdownBlock(node, depth))
    .filter(Boolean)
    .join("\n\n");
}

function renderMarkdownBlock(node: JSONContent, depth: number): string {
  const children = node.content ?? [];
  switch (node.type) {
    case "paragraph":
      return renderMarkdownInline(children);
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level) || 1));
      return `${"#".repeat(level)} ${renderMarkdownInline(children)}`.trimEnd();
    }
    case "bulletList":
      return renderMarkdownList(children, depth, false);
    case "orderedList":
      return renderMarkdownList(children, depth, true);
    case "blockquote":
      return renderMarkdownBlocks(children, depth)
        .split("\n")
        .map((line) => `> ${line}`.trimEnd())
        .join("\n");
    case "codeBlock":
      return ["```", extractRichTextPlainText(node), "```"].join("\n");
    case "horizontalRule":
      return "---";
    case "hardBreak":
      return "  \n";
    case "text":
      return renderMarkdownInline([node]);
    default:
      return children.length ? renderMarkdownBlocks(children, depth) : "";
  }
}

function renderMarkdownList(items: JSONContent[], depth: number, ordered: boolean): string {
  const indent = "  ".repeat(depth);
  return items.map((item, index) => {
    const blocks = item.content ?? [];
    const first = blocks[0];
    const firstText = first?.type === "paragraph"
      ? renderMarkdownInline(first.content ?? [])
      : first
        ? renderMarkdownBlock(first, depth)
        : "";
    const marker = ordered ? `${index + 1}.` : "-";
    const lines = [`${indent}${marker} ${firstText}`.trimEnd()];
    for (const block of blocks.slice(1)) {
      const rendered = renderMarkdownBlock(block, depth + 1);
      if (!rendered) continue;
      lines.push(rendered.split("\n").map((line) => `${"  ".repeat(depth + 1)}${line}`).join("\n"));
    }
    return lines.join("\n");
  }).join("\n");
}

function renderMarkdownInline(nodes: JSONContent[]): string {
  return nodes.map((node) => {
    if (node.type === "hardBreak") return "  \n";
    if (node.type !== "text" || typeof node.text !== "string") return renderMarkdownBlock(node, 0);

    let value = node.text.replace(/\\/gu, "\\\\").replace(/([`*_{}[\]<>])/gu, "\\$1");
    for (const mark of node.marks ?? []) {
      switch (mark.type) {
        case "bold": value = `**${value}**`; break;
        case "italic": value = `*${value}*`; break;
        case "strike": value = `~~${value}~~`; break;
        case "code": value = `\`${node.text.replace(/`/gu, "\\`")}\``; break;
        case "highlight": {
          const color = typeof mark.attrs?.color === "string" ? mark.attrs.color.replace(/"/gu, "&quot;") : "#F53F3F";
          value = `<mark style="background-color: ${color}">${value}</mark>`;
          break;
        }
        default: break;
      }
    }
    return value;
  }).join("");
}

export function createTextNodeContent(document: RichTextDocument): TextNodeContent {
  const plainText = extractRichTextPlainText(document);
  if (isLegacyTextPlaceholder(plainText)) {
    return { kind: "text", body: "", document: createRichTextDocument() };
  }
  return {
    kind: "text",
    body: plainText,
    document,
  };
}

export function getTextContentPlainText(content: NodeContent | undefined): string {
  if (content?.kind !== "text") return "";
  const plainText = content.document ? extractRichTextPlainText(content.document) : content.body;
  return isLegacyTextPlaceholder(plainText) ? "" : plainText;
}

export function isLegacyTextPlaceholder(value: string | undefined): boolean {
  return value?.replace(/\s+/gu, " ").trim() === LEGACY_TEXT_PLACEHOLDER;
}

/** Convert the neutral Markdown returned by Composer v1 into the shared TipTap JSON shape. */
export function parseMarkdownToRichText(markdown: string): RichTextDocument {
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const blocks: JSONContent[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trimEnd();
    if (!line.trim()) { index += 1; continue; }
    const heading = /^(#{1,3})\s+(.+)$/u.exec(line);
    if (heading) {
      blocks.push({ type: "heading", attrs: { level: heading[1].length }, content: parseMarkdownInline(heading[2]) });
      index += 1;
      continue;
    }
    if (/^([-*_])(?:\s*\1){2,}\s*$/u.test(line)) {
      blocks.push({ type: "horizontalRule" });
      index += 1;
      continue;
    }
    const list = /^(\s*)([-*+] |\d+[.)] )(.+)$/u.exec(line);
    if (list) {
      const ordered = /^\d/.test(list[2]);
      const items: JSONContent[] = [];
      while (index < lines.length) {
        const item = /^(\s*)([-*+] |\d+[.)] )(.+)$/u.exec(lines[index].trimEnd());
        if (!item || /^\d/.test(item[2]) !== ordered) break;
        items.push({ type: "listItem", content: [{ type: "paragraph", content: parseMarkdownInline(item[3]) }] });
        index += 1;
      }
      blocks.push({ type: ordered ? "orderedList" : "bulletList", content: items });
      continue;
    }
    const paragraph: string[] = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isMarkdownBlockStart(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", content: parseMarkdownInline(paragraph.join("\n")) });
  }
  return { type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] };
}

function parseMarkdownInline(value: string): JSONContent[] {
  const result: JSONContent[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|(?<!\*)\*[^*]+\*(?!\*)|(?<!_)_[^_]+_(?!_)|`[^`]+`)/gu;
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) result.push({ type: "text", text: value.slice(cursor, start) });
    const token = match[0];
    const wrapped = token.slice(2, -2);
    const single = token.slice(1, -1);
    const mark = token.startsWith("**") || token.startsWith("__")
      ? "bold"
      : token.startsWith("~~") ? "strike" : token.startsWith("`") ? "code" : "italic";
    result.push({ type: "text", text: token.startsWith("**") || token.startsWith("__") || token.startsWith("~~") ? wrapped : single, marks: [{ type: mark }] });
    cursor = start + token.length;
  }
  if (cursor < value.length) result.push({ type: "text", text: value.slice(cursor) });
  return result;
}

function isMarkdownBlockStart(value: string): boolean {
  return /^(#{1,3})\s+/.test(value) || /^(?:[-*+] |\d+[.)] )/.test(value) || /^([-*_])(?:\s*\1){2,}\s*$/.test(value);
}
