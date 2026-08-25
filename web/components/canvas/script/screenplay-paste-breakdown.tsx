"use client";

import { useEffect, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";

/** 剧本粘贴 + AI 拆镜入口（空态块状 / 底部内联两形态；从 screenplay-tab 拆出控规模）。 */
export function PasteBreakdown({ busy, onPaste, onBreakdown, inline, preset, onPresetApplied, inputRef }: {
  busy: boolean;
  onPaste: (text: string) => void;
  onBreakdown: () => void;
  inline?: boolean;
  /** G12 示例剧本：填入粘贴框（不自动拆镜，用户自己点 AI 拆镜）。 */
  preset?: string;
  /** preset 应用后回调（父层清空，便于重复点击再次填充）。 */
  onPresetApplied?: () => void;
  /** 空态三入口「写剧本/填入示例」卡片聚焦用。 */
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const [text, setText] = useState("");
  useEffect(() => { if (preset) { setText(preset); onPresetApplied?.(); } }, [preset, onPresetApplied]);
  return (
    <div className={inline ? "flex min-w-0 flex-1 items-center gap-2" : "flex w-full flex-col gap-2"}>
      <textarea
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="粘贴剧本文本…"
        className={`min-w-0 rounded-lg bg-surface-input px-2.5 py-2 text-[12px] text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1 ${inline ? "h-8 flex-1 resize-none" : "h-20 w-full resize-y"}`}
        aria-label="剧本粘贴"
      />
      <Button
        type="button"
        size="sm"
        className="shrink-0 gap-1 text-xs"
        disabled={busy || (!text.trim())}
        onClick={() => { onPaste(text); setText(""); }}
      >
        {busy ? "AI 拆镜中…" : "AI 拆镜"}
      </Button>
      {!inline ? (
        <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={onBreakdown}>
          用当前场次拆镜
        </Button>
      ) : null}
    </div>
  );
}
