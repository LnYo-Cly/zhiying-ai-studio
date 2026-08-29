"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { composeShotPrompts } from "@/lib/zhiying/script-compose-prompts";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

/**
 * G17 AI 合成提示词：按场调 compose-prompts 端点为全镜撰写完整图像 prompt，
 * 一次性回写全部 shot.promptOverride（单次 emit，避免逐镜 patch 的并发丢更新）。
 * 全部镜头有画面描述（visual）才可用；纯 LLM 文本生成，积分消耗较低。
 */
export function ShotsComposeButton({ projectId, scenes, styleContext, onApply }: {
  projectId?: string;
  scenes: SceneSection[];
  styleContext?: string;
  /** 全量回写（panel 单次 emit）。 */
  onApply: (updates: Array<{ sceneId: string; shotId: string; promptOverride: string }>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const shots = scenes.flatMap((s) => s.shots);
  const missingVisual = shots.filter((s) => !s.visual.trim()).length;
  const disabled = busy || shots.length === 0 || missingVisual > 0;

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const maps = await Promise.all(scenes.filter((s) => s.shots.length > 0).map(async (scene) => {
        const prompts = await composeShotPrompts(projectId, scene.shots, { styleContext, sceneHeading: scene.heading });
        return [...prompts].filter(([, prompt]) => prompt).map(([shotId, prompt]) => ({ sceneId: scene.id, shotId, promptOverride: prompt }));
      }));
      const updates = maps.flat();
      onApply(updates);
      toast.add({ title: `已为 ${updates.length}/${shots.length} 镜生成完整提示词`, type: updates.length ? "success" : "warning" });
      setOpen(false);
    } catch (e) {
      toast.add({ title: e instanceof Error ? e.message : "合成提示词失败，请重试", type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={disabled} title={missingVisual > 0 ? `${missingVisual} 镜缺画面描述，补齐后可用` : "为全部镜头生成完整生成提示词"} onClick={() => setOpen(true)} data-compose-prompts>
        <Sparkles className="size-3" />{busy ? "合成中…" : "AI 合成提示词"}
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>AI 合成提示词</DialogTitle></DialogHeader>
          <p className="text-xs leading-5 text-ink-muted">
            将为 {shots.length} 个镜头逐镜生成完整图像生成提示词，并覆盖各镜现有自定义提示词（可在镜头卡高级区继续编辑）。纯 LLM 文本生成，积分消耗较低。
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={() => setOpen(false)}>取消</Button>
            <Button type="button" size="sm" className="text-xs" disabled={busy} onClick={() => void run()}>{busy ? "合成中…" : "开始合成"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
