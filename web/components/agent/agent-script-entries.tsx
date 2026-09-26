"use client";

import { useRef, useState } from "react";
import { FileUp, LayoutTemplate } from "lucide-react";

import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { buildStoryAdaptPrompt } from "@/lib/zhiying/script-doc";
import { ScriptPresetDialog } from "@/components/canvas/script/script-preset-dialog";

/**
 * Agent 坞空态剧本入口（LibTV 1.5 剧本链 skill 面）：
 * - 「从爆款预设开始剧本原创」→ 剧本设定器 Dialog（Top8 预设 + 结构化参数），确认后组装 prompt。
 * - 「上传故事来改编」→ 读本地 txt/md/fountain → 改编 prompt。
 * 两条都走 onSubmit（同一 Agent 会话通道），不做本地假生成。
 */

const STORY_FILE_LIMIT = 12_000;

export function AgentScriptEntries({ onSubmit }: { onSubmit: (text: string) => void }) {
  const [presetOpen, setPresetOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const readStoryFile = async (file: File) => {
    const story = (await file.text()).trim();
    if (!story) {
      toast.add({ title: "文件为空，未发送", type: "error" });
      return;
    }
    if (story.length > STORY_FILE_LIMIT) {
      toast.add({ title: `故事较长，已截取前 ${STORY_FILE_LIMIT} 字发送改编` });
    }
    onSubmit(buildStoryAdaptPrompt(story.slice(0, STORY_FILE_LIMIT)));
  };

  return (
    <div className="w-full max-w-[357px]" data-agent-script-entries>
      <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-floor">剧本</div>
      <div className="grid grid-cols-2 gap-2">
        <Card className="h-[63px] justify-center rounded-2xl border border-line-strong bg-surface-input p-0 ring-0 transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.96]">
          <button
            type="button"
            className="flex size-full flex-col justify-center gap-1 rounded-2xl px-3 py-2 text-left"
            onClick={() => setPresetOpen(true)}
            aria-label="从爆款预设开始剧本原创"
          >
            <span className="flex w-full items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-hover">
                <LayoutTemplate className="size-3.5 text-ink-muted" />
              </span>
              <span className="truncate text-xs font-bold text-ink">从爆款预设开始剧本原创</span>
            </span>
            <span className="line-clamp-3 text-[11px] leading-4 text-ink-floor">Top8 题材 + 参数设定器</span>
          </button>
        </Card>
        <Card className="h-[63px] justify-center rounded-2xl border border-line-strong bg-surface-input p-0 ring-0 transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.96]">
          <button
            type="button"
            className="flex size-full flex-col justify-center gap-1 rounded-2xl px-3 py-2 text-left"
            onClick={() => fileRef.current?.click()}
            aria-label="上传故事来改编"
          >
            <span className="flex w-full items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-hover">
                <FileUp className="size-3.5 text-ink-muted" />
              </span>
              <span className="truncate text-xs font-bold text-ink">上传故事来改编</span>
            </span>
            <span className="line-clamp-3 text-[11px] leading-4 text-ink-floor">txt / md / fountain</span>
          </button>
        </Card>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".txt,.md,.fountain,text/plain"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readStoryFile(file);
        }}
      />
      <ScriptPresetDialog open={presetOpen} onOpenChange={setPresetOpen} onSubmit={onSubmit} />
    </div>
  );
}
