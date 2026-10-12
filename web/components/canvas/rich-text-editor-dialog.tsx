"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Save } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { extractRichTextPlainText, type RichTextDocument } from "@/lib/zhiying/workflow-model";
import { countTextChars, countTextWords } from "@/lib/zhiying/text-count";
import { RichTextEditor } from "./rich-text-editor";

/**
 * 文本放大编辑 dialog（影策 canvas-text-editor-modal 对照）：
 * 尺寸 min(1180px,100vw-24) × min(88dvh,840)；头显字数·词数与脏态；
 * 草稿缓冲 + 保存提交 + 脏关闭确认 + Ctrl/⌘S；标题沿知影习惯只读（卡上改名）。
 */
export function RichTextEditorDialog({
  title,
  content,
  onChange,
  onClose,
}: {
  title: string;
  content: RichTextDocument;
  onChange: (next: RichTextDocument) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(content);
  const [dirty, setDirty] = useState(false);
  const baselineRef = useRef(JSON.stringify(content));

  // 父级换节点（content 语义变化）时重置草稿；同义重渲染不碰脏态。
  useEffect(() => {
    const next = JSON.stringify(content);
    if (baselineRef.current !== next) {
      baselineRef.current = next;
      setDraft(content);
      setDirty(false);
    }
  }, [content]);

  const plain = useMemo(() => extractRichTextPlainText(draft), [draft]);

  const handleDraftChange = (next: RichTextDocument) => {
    setDraft(next);
    setDirty(JSON.stringify(next) !== baselineRef.current);
  };

  const save = () => {
    onChange(draft);
    baselineRef.current = JSON.stringify(draft);
    setDirty(false);
  };

  const requestClose = () => {
    if (dirty && !window.confirm("放弃未保存的修改？关闭后本次编辑不会写回画布节点。")) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ui Dialog：portal/遮罩/Escape/滚动锁/焦点陷阱自带；关闭统一走脏确认。
  return (
    <Dialog open onOpenChange={(next) => { if (!next) requestClose(); }}>
      <DialogContent
        showCloseButton
        data-rich-text-dialog
        className="flex h-[min(88dvh,840px)] w-[min(1180px,calc(100vw-24px))] max-w-none flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-none"
      >
        <DialogTitle className="sr-only">{`编辑 ${title}`}</DialogTitle>
        <div data-rich-text-dialog-panel className="flex min-h-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line-soft px-5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-floor">文本编辑</span>
              <h2 className="truncate text-[15px] font-bold text-ink">{title}</h2>
            </div>
            <span data-rich-text-counts className="hidden shrink-0 text-xs tabular-nums text-ink-muted sm:inline">
              {countTextChars(plain).toLocaleString("zh-CN")} 字 · {countTextWords(plain).toLocaleString("zh-CN")} 词
            </span>
            <span data-rich-text-dirty={dirty || undefined} className={`ml-auto hidden shrink-0 text-xs sm:inline ${dirty ? "text-primary" : "text-ink-muted"}`}>
              {dirty ? "有未保存修改" : "已保存"}
            </span>
            <Button size="sm" disabled={!dirty} onClick={save} data-rich-text-save>
              <Save className="size-3.5" />保存
            </Button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[920px] px-6 pb-8">
              <RichTextEditor content={draft} onChange={handleDraftChange} onEscape={requestClose} expanded />
            </div>
          </div>
          <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-line-soft px-5 text-[11px] text-ink-muted">
            <span className="hidden sm:inline">支持标题、列表、引用、链接、代码和颜色格式</span>
            <span className="ml-auto">Ctrl/⌘S 保存</span>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
