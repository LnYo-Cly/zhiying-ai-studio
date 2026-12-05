"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/auth/auth-client";
import { fountainToScenes } from "@/lib/zhiying/fountain";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

/**
 * G11 AI 扩写剧本：梗概 → /api/v1/script/generate（structured:false，返回 rawText）
 * → fountain 解析追加为新场次（不覆盖现有场）。busy 态与错误提示都在 Popover 内。
 */
export function ScriptExpand({ onAppend, onNotice, primary }: {
  /** 扩写成功：追加的场列表（screenplay-tab 负责合入 content）。 */
  onAppend: (scenes: SceneSection[]) => void;
  /** 成功提示（emerald notice，由 screenplay-tab 显示）。 */
  onNotice: (message: string) => void;
  /** 空态入口卡片主按钮形态（实心满宽）。 */
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [synopsis, setSynopsis] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!synopsis.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ rawText?: string }>("/api/v1/script/generate", {
        method: "POST",
        body: { context: `把以下梗概扩写为完整短剧剧本（场景头 INT./EXT. 格式，含对白）：\n${synopsis.trim()}`, structured: false },
      });
      const added = fountainToScenes(result.rawText ?? "");
      if (!added.length) throw new Error("扩写结果未识别到场景头，请调整梗概重试");
      onAppend(added);
      onNotice(`已扩写并追加 ${added.length} 场`);
      setSynopsis("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "扩写失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setError(null); }}>
      <PopoverTrigger render={<Button type="button" variant={primary ? "default" : "outline"} size="sm" className={`gap-1 text-xs ${primary ? "w-full" : ""}`} data-script-expand />}>
        <Sparkles className="size-3" />{busy ? "扩写中…" : "AI 扩写剧本"}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <p className="mb-1.5 text-[11px] font-bold text-ink">输入梗概，扩写为完整剧本</p>
        <textarea
          value={synopsis}
          onChange={(e) => setSynopsis(e.target.value)}
          className="h-20 w-full resize-none rounded bg-surface-input px-2 py-1.5 text-xs leading-5 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
          placeholder="几句话的故事梗概…（扩写结果追加为新场次）"
          aria-label="故事梗概"
        />
        {error ? <p role="alert" className="mt-1 text-[11px] text-accent-danger">{error}</p> : null}
        <div className="mt-1.5 flex justify-end">
          <Button type="button" size="sm" className="h-6 px-2 text-[11px]" disabled={busy || !synopsis.trim()} onClick={() => void run()}>
            {busy ? "扩写中…" : "开始扩写"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
