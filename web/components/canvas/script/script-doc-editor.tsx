"use client";

import { useEffect, useRef, useState } from "react";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";
import { SendHorizonal, Wand2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { fountainToScenes } from "@/lib/zhiying/fountain";
import {
  assistantPlainText,
  buildDocAdjustPrompt,
  buildDocSeedPrompt,
  buildDocSkeletonMarkdown,
  buildEpisodePrompt,
  buildSectionRewritePrompt,
  docMarkdownOf,
  docMarkdownToRichText,
  latestAssistantAfter,
  listDocHeadings,
  richTextToDocMarkdown,
  withDocMarkdown,
  type DocHeading,
  type DocPendingRequest,
  type ScriptAgentBridge,
} from "@/lib/zhiying/script-doc";
import type { SceneSection, ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { ScriptDocAgentCard } from "./script-doc-agent-card";

/**
 * 剧本文档编辑器（LibTV 1.5 剧本链·设定文档 tab）：
 * 左侧分节大纲导航 + TipTap 正文 + 段选 AI 改写浮条 + 右侧剧本 Agent 就地确认卡。
 * 持久化 = content.screenplay.source 的 markdown 序列化（沿用既有 schema，不新增存储）。
 */

export interface ScriptDocEditorProps {
  content: ScriptNodeContentV2;
  /** 节点标题（「让 Agent 起草」prompt 语境）。 */
  title?: string;
  onChange: (next: ScriptNodeContentV2) => void;
  /** 画布 Agent 会话桥；缺省时右栏提示不可用、改写/确认禁用。 */
  bridge?: ScriptAgentBridge;
  /** 第 1 集回复 → 场次数组，交给 panel 的预审浮层落地。 */
  onApplyScenes: (scenes: SceneSection[]) => void;
}

type SelectionBubble = { from: number; to: number; top: number; left: number; text: string; section?: string };

export function ScriptDocEditor({ content, title, onChange, bridge, onApplyScenes }: ScriptDocEditorProps) {
  const markdown = docMarkdownOf(content);
  const contentRef = useRef(content);
  contentRef.current = content;
  const hostRef = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<DocHeading[]>([]);
  const [bubble, setBubble] = useState<SelectionBubble | null>(null);
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [request, setRequest] = useState<DocPendingRequest | null>(null);

  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false, underline: false })],
    content: docMarkdownToRichText(markdown),
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "markdown min-h-[280px] px-5 py-4 text-[13px] leading-6 text-ink-soft focus:outline-none" },
    },
    onUpdate: ({ editor: instance }) => {
      const next = instance.getJSON();
      setHeadings(listDocHeadings(next));
      onChange(withDocMarkdown(contentRef.current, richTextToDocMarkdown(next)));
    },
    onSelectionUpdate: ({ editor: instance }) => {
      const { from, to, empty } = instance.state.selection;
      if (empty) { setBubble(null); setRewriteOpen(false); return; }
      let section: string | undefined;
      instance.state.doc.forEach((node, offset) => {
        if (offset <= from && node.type.name === "heading") section = node.textContent;
      });
      const host = hostRef.current?.getBoundingClientRect();
      const coords = instance.view.coordsAtPos(from);
      setBubble({
        from,
        to,
        text: instance.state.doc.textBetween(from, to, "\n"),
        section,
        top: Math.max(4, coords.top - (host?.top ?? 0) - 40),
        left: Math.max(4, coords.left - (host?.left ?? 0)),
      });
      setRewriteOpen(false);
      setInstruction("");
    },
    onCreate: ({ editor: instance }) => setHeadings(listDocHeadings(instance.getJSON())),
  });

  // 外部回写（Agent 应用/撤销）：序列化不同步时才重置文档。
  useEffect(() => {
    if (!editor || richTextToDocMarkdown(editor.getJSON()) === markdown) return;
    editor.commands.setContent(docMarkdownToRichText(markdown), { emitUpdate: false });
    setHeadings(listDocHeadings(editor.getJSON()));
  }, [editor, markdown]);

  const reply = request && bridge ? latestAssistantAfter(bridge.messages, request.baseline) : null;

  const send = (partial: Omit<DocPendingRequest, "baseline">, prompt: string) => {
    if (!bridge || bridge.locked) return;
    const baseline = bridge.messages.length;
    bridge.send(prompt);
    setRequest({ ...partial, baseline });
  };

  const applyReply = () => {
    if (!editor || !request || !reply) return;
    const text = assistantPlainText(reply);
    if (!text) return;
    if (request.kind === "episode") {
      onApplyScenes(fountainToScenes(text));
    } else if (request.kind === "section" && request.from !== undefined && request.to !== undefined) {
      const current = editor.state.doc.textBetween(request.from, request.to, "\n");
      if (current !== request.selectedText) {
        toast.add({ title: "选区内容已变化，请重新选择后改写", type: "error" });
        return;
      }
      editor.chain().insertContentAt({ from: request.from, to: request.to }, docMarkdownToRichText(text).content ?? []).focus().run();
    } else {
      editor.commands.setContent(docMarkdownToRichText(text));
    }
    setRequest(null);
  };

  const jumpToHeading = (index: number) => {
    if (!editor) return;
    let pos = 1;
    editor.state.doc.forEach((node, offset, i) => { if (i === index) pos = offset + 1; });
    editor.chain().focus().setTextSelection(pos).scrollIntoView().run();
  };

  const empty = !markdown.trim();

  return (
    <div className="flex min-h-0 flex-1">
      {/* 分节大纲导航 */}
      <aside className="flex w-36 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line-soft py-2 pl-2 pr-1.5">
        <div className="mb-1 px-1.5 text-[10px] uppercase tracking-wider text-ink-floor">大纲</div>
        {headings.map((heading) => (
          <button
            key={`${heading.index}-${heading.text}`}
            type="button"
            onClick={() => jumpToHeading(heading.index)}
            title={heading.text}
            className="truncate rounded-md px-1.5 py-1 text-left text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink-soft"
            style={{ paddingLeft: `${6 + (Math.min(3, heading.level) - 1) * 10}px` }}
          >
            {heading.text}
          </button>
        ))}
        {!headings.length ? <p className="px-1.5 text-[11px] leading-5 text-ink-floor">无分节标题</p> : null}
      </aside>

      {/* 正文 */}
      <div ref={hostRef} className="relative min-w-0 flex-1 overflow-y-auto">
        {empty ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-surface-base/80">
            <p className="text-[11px] text-ink-muted">设定文档还是空的，两种起步方式：</p>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => editor?.commands.setContent(docMarkdownToRichText(buildDocSkeletonMarkdown()))}>
                插入分节骨架
              </Button>
              <Button
                size="sm"
                disabled={!bridge || bridge.locked}
                onClick={() => send({ kind: "doc" }, buildDocSeedPrompt(title))}
              >
                让 Agent 起草设定文档
              </Button>
            </div>
          </div>
        ) : null}
        <EditorContent editor={editor} />

        {/* 段选改写浮条（mousedown 防编辑器失焦丢选区） */}
        {bubble ? (
          <div
            className="absolute z-20 flex items-center gap-1.5 rounded-lg border border-line-soft bg-surface-popover p-1.5 shadow-pop"
            style={{ top: bubble.top, left: bubble.left }}
            onMouseDown={(event) => event.preventDefault()}
          >
            {rewriteOpen ? (
              <>
                <Input
                  autoFocus
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="改写要求，例如：更简洁 / 更有张力"
                  className="h-6 w-48 text-[11px]"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      send(
                        { kind: "section", from: bubble.from, to: bubble.to, selectedText: bubble.text },
                        buildSectionRewritePrompt({ section: bubble.section, selectedText: bubble.text, instruction, docMarkdown: markdown }),
                      );
                      setBubble(null);
                      setRewriteOpen(false);
                    }
                  }}
                />
                <Button
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  disabled={!bridge || bridge.locked}
                  onClick={() => {
                    send(
                      { kind: "section", from: bubble.from, to: bubble.to, selectedText: bubble.text },
                      buildSectionRewritePrompt({ section: bubble.section, selectedText: bubble.text, instruction, docMarkdown: markdown }),
                    );
                    setBubble(null);
                    setRewriteOpen(false);
                  }}
                >
                  <SendHorizonal className="size-3" />
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-2 text-[11px]"
                disabled={!bridge || bridge.locked}
                onClick={() => setRewriteOpen(true)}
                title={bridge ? undefined : "Agent 会话未连接"}
              >
                <Wand2 className="size-3" />
                AI 改写{bubble.section ? `「${bubble.section}」` : ""}片段
              </Button>
            )}
          </div>
        ) : null}
      </div>

      <ScriptDocAgentCard
        bridge={bridge}
        request={request}
        reply={reply}
        docEmpty={empty}
        onStartEpisode={() => send({ kind: "episode" }, buildEpisodePrompt(markdown))}
        onStartAdjust={(feedback) => send({ kind: "doc" }, buildDocAdjustPrompt(feedback, markdown))}
        onApplyReply={applyReply}
        onDiscardRequest={() => setRequest(null)}
      />
    </div>
  );
}
