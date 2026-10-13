"use client";

import { useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createCreativeCatalogStyle, type CreativeCatalogItem, type CreativeStyleDraft } from "@/lib/zhiying/creative-catalog-api";

/**
 * 新建风格（影策 style-profile-editor 对照之精简版）：
 * 身份（名称/简介/封面/标签）+ 提示词（正/负），存入 promptPayload。
 */
export function CreativeStyleEditorModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: CreativeCatalogItem) => void;
}) {
  const [draft, setDraft] = useState<CreativeStyleDraft>({ name: "", tags: [], prompt: "" });
  const [tagInput, setTagInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = (next: Partial<CreativeStyleDraft>) => setDraft((current) => ({ ...current, ...next }));
  const canSave = draft.name.trim().length > 0 && draft.prompt.trim().length > 0 && !busy;

  const addTag = () => {
    const value = tagInput.trim().replace(/，/g, ",").split(",").map((s) => s.trim()).filter(Boolean);
    if (!value.length) return;
    patch({ tags: [...new Set([...draft.tags, ...value])].slice(0, 20) });
    setTagInput("");
  };

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      const item = await createCreativeCatalogStyle({
        ...draft,
        name: draft.name.trim(),
        prompt: draft.prompt.trim(),
      });
      onCreated(item);
      setDraft({ name: "", tags: [], prompt: "" });
      setTagInput("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent showCloseButton data-style-editor-modal className="flex max-h-[88dvh] w-[min(560px,94vw)] flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-[560px]">
        <DialogTitle className="sr-only">新建风格</DialogTitle>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft pl-5 pr-11">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-floor">新建风格</span>
          <div className="min-w-0 flex-1" />
          <Button size="sm" disabled={!canSave} onClick={() => void save()} data-style-editor-save>
            {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}保存
          </Button>
        </header>
        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-5">
          {error ? <p className="text-xs text-red-300" role="alert">{error}</p> : null}
          <label className="grid gap-1 text-xs text-ink-muted">
            风格名称 *
            <Input value={draft.name} maxLength={80} placeholder="例如：东方志怪 · 工笔暗彩" onChange={(e) => patch({ name: e.target.value })} aria-label="风格名称" />
          </label>
          <label className="grid gap-1 text-xs text-ink-muted">
            风格简介
            <Textarea value={draft.description ?? ""} rows={2} maxLength={500} placeholder="适用题材、画面气质和核心辨识度" onChange={(e) => patch({ description: e.target.value })} aria-label="风格简介" />
          </label>
          <label className="grid gap-1 text-xs text-ink-muted">
            封面图 URL
            <Input value={draft.previewUri ?? ""} placeholder="可访问的图片地址（选填）" onChange={(e) => patch({ previewUri: e.target.value })} aria-label="封面图 URL" />
          </label>
          <div className="grid gap-1 text-xs text-ink-muted">
            标签
            <div className="flex gap-1.5">
              <Input
                value={tagInput}
                placeholder="输入后回车添加，逗号分隔多个"
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
                aria-label="添加标签"
              />
              <Button type="button" variant="outline" size="sm" onClick={addTag}>添加</Button>
            </div>
            {draft.tags.length ? (
              <div className="flex flex-wrap gap-1.5">
                {draft.tags.map((tag) => (
                  <button key={tag} type="button" className="rounded-full bg-surface-hover px-2.5 py-1 text-[11px] text-ink" title="点击移除" onClick={() => patch({ tags: draft.tags.filter((t) => t !== tag) })}>{tag} ×</button>
                ))}
              </div>
            ) : null}
          </div>
          <label className="grid gap-1 text-xs text-ink-muted">
            视觉提示词 *
            <Textarea value={draft.prompt} rows={5} placeholder="视觉媒介、角色设计、色彩、材质、影像基线和一致性规则……" onChange={(e) => patch({ prompt: e.target.value })} aria-label="视觉提示词" />
          </label>
          <label className="grid gap-1 text-xs text-ink-muted">
            负面提示词
            <Textarea value={draft.negativePrompt ?? ""} rows={3} placeholder="全项目避免的媒介漂移、人物错误、文字水印等" onChange={(e) => patch({ negativePrompt: e.target.value })} aria-label="负面提示词" />
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
