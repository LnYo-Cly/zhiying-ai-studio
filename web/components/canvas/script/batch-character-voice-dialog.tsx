"use client";

import { useEffect, useMemo, useState } from "react";
import { AudioLines, Check, Loader2, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { CHARACTER_VOICE_PRESETS } from "@/lib/zhiying/character-studio";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CharacterVoiceBinding } from "@/lib/zhiying/workflow-types";
import { BatchCharacterVoiceRow, type BatchVoiceRowDraft } from "./batch-character-voice-row";
import {
  defaultVoicePresetForIndex,
  synthesizeCharacterAudition,
  type BatchVoiceCharacterItem,
} from "./batch-character-voice-utils";

export interface BatchCharacterVoiceDialogProps {
  open: boolean;
  projectId?: string;
  characters: BatchVoiceCharacterItem[];
  onApplyBindings: (bindings: Record<string, CharacterVoiceBinding>) => Promise<void> | void;
  onClose: () => void;
}

/** 角色声线批量生成与一键绑定弹窗：统一展示全片角色绑定态、试听台词、音色预设与批量 TTS 试听。 */
export function BatchCharacterVoiceDialog({
  open,
  projectId,
  characters,
  onApplyBindings,
  onClose,
}: BatchCharacterVoiceDialogProps) {
  const [audioModels, setAudioModels] = useState<ModelCatalogItem[]>([]);
  const [modelId, setModelId] = useState<string>("");
  const [rows, setRows] = useState<Record<string, BatchVoiceRowDraft>>({});
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    listComposerModels("audio")
      .then((list) => {
        if (!alive) return;
        const enabled = list.filter((m) => m.enabled);
        setAudioModels(enabled);
        setModelId((prev) => prev || enabled[0]?.id || "");
      })
      .catch(() => { /* 无模型目录时仍允许调用默认 TTS 路由 */ });
    return () => { alive = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setRows((prev) => {
      const next: Record<string, BatchVoiceRowDraft> = { ...prev };
      characters.forEach((char, idx) => {
        if (!next[char.nodeId]) {
          next[char.nodeId] = {
            voice: char.currentBinding?.voice || defaultVoicePresetForIndex(idx),
            auditionLine: char.defaultAuditionLine,
            status: "idle",
          };
        }
      });
      return next;
    });
  }, [open, characters]);

  const boundCount = useMemo(
    () => characters.filter((c) => Boolean(c.currentBinding?.voice || c.currentBinding?.referenceAssetId)).length,
    [characters],
  );
  const unboundChars = useMemo(
    () => characters.filter((c) => !(c.currentBinding?.voice || c.currentBinding?.referenceAssetId)),
    [characters],
  );

  const patchRow = (nodeId: string, patch: Partial<BatchVoiceRowDraft>) => {
    setRows((prev) => {
      const cur = prev[nodeId] ?? { voice: CHARACTER_VOICE_PRESETS[0], auditionLine: "", status: "idle" as const };
      return { ...prev, [nodeId]: { ...cur, ...patch } };
    });
  };

  const generateOne = async (char: BatchVoiceCharacterItem, index: number) => {
    const row = rows[char.nodeId];
    const text = (row?.auditionLine ?? char.defaultAuditionLine).trim();
    const voice = row?.voice || char.currentBinding?.voice || defaultVoicePresetForIndex(index);
    if (!text) {
      patchRow(char.nodeId, { status: "error", error: "请先填写试听台词" });
      return;
    }
    patchRow(char.nodeId, { status: "generating", error: undefined });
    try {
      const src = await synthesizeCharacterAudition({ text, voice, modelId: modelId || char.currentBinding?.modelId });
      patchRow(char.nodeId, { status: "ready", audioSrc: src, error: undefined });
    } catch (cause) {
      patchRow(char.nodeId, {
        status: "error",
        error: cause instanceof Error ? cause.message : "试听合成失败",
      });
    }
  };

  const generateUnboundBatch = async () => {
    if (!unboundChars.length || batchProgress) return;
    setBatchProgress({ done: 0, total: unboundChars.length });
    let completed = 0;
    try {
      for (const char of unboundChars) {
        const idx = characters.findIndex((c) => c.nodeId === char.nodeId);
        await generateOne(char, idx >= 0 ? idx : completed);
        completed += 1;
        setBatchProgress({ done: completed, total: unboundChars.length });
      }
    } finally {
      setBatchProgress(null);
    }
  };

  const applyForCharacters = async (targets: BatchVoiceCharacterItem[]) => {
    if (!targets.length || applying) return;
    const bindings: Record<string, CharacterVoiceBinding> = {};
    targets.forEach((char, idx) => {
      const row = rows[char.nodeId];
      const voice = (row?.voice || char.currentBinding?.voice || defaultVoicePresetForIndex(idx)).trim();
      bindings[char.nodeId] = {
        modelId: modelId || char.currentBinding?.modelId || undefined,
        voice,
      };
    });
    setApplying(true);
    try {
      await onApplyBindings(bindings);
      toast.add({
        title: targets.length === 1
          ? `已为「${targets[0].name}」绑定声线`
          : `已批量应用 ${targets.length} 个角色声线绑定`,
      });
    } finally {
      setApplying(false);
    }
  };

  const busy = Boolean(batchProgress) || applying;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent
        className="flex max-h-[86vh] w-[min(94vw,720px)] max-w-none flex-col gap-3 sm:max-w-[720px]"
        data-batch-voice-dialog
      >
        <DialogHeader>
          <div className="flex items-center gap-2">
            <AudioLines className="size-4 text-canvas-emphasis" aria-hidden="true" />
            <DialogTitle>角色声线批量配置</DialogTitle>
          </div>
          <DialogDescription>
            统一查看剧集角色的声线绑定状态、试听台词与音色预设，支持一键批量生成试听并应用绑定。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-soft bg-surface-node/60 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[11px] tabular-nums">共 {characters.length} 位角色</Badge>
            <Badge className="bg-accent-success/15 text-[11px] tabular-nums text-accent-success">已绑定 {boundCount}</Badge>
            <Badge variant="outline" className="border-accent-warning/40 text-[11px] tabular-nums text-accent-warning">
              未绑定 {unboundChars.length}
            </Badge>
          </div>
          <div className="min-w-0 flex-1" />
          {audioModels.length > 0 ? (
            <Select value={modelId} onValueChange={(v) => setModelId(v || "")}>
              <SelectTrigger size="sm" className="h-7 w-40 text-[11px]" aria-label="音频模型">
                <SelectValue placeholder="音频模型" />
              </SelectTrigger>
              <SelectContent>
                {audioModels.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-[11px]">{m.displayName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 border-line px-2.5 text-[11px] text-ink hover:bg-surface-hover"
            disabled={unboundChars.length === 0 || busy}
            onClick={() => void generateUnboundBatch()}
            data-batch-voice-generate-unbound
          >
            {batchProgress ? (
              <><Loader2 className="size-3 animate-spin" />生成中 ({batchProgress.done}/{batchProgress.total})…</>
            ) : (
              <><Sparkles className="size-3" />一键为未绑定角色批量生成试听</>
            )}
          </Button>
        </div>

        <ScrollArea className="max-h-[48vh] pr-1">
          {characters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-soft py-10 text-center text-xs text-ink-floor">
              当前剧本尚未引用或建立角色节点；在镜头卡片或画布中添加角色后即可在此批量配声线。
            </div>
          ) : (
            <div className="space-y-2" data-batch-voice-list>
              {characters.map((char, idx) => (
                <BatchCharacterVoiceRow
                  key={char.nodeId}
                  char={char}
                  row={rows[char.nodeId] ?? {
                    voice: char.currentBinding?.voice || defaultVoicePresetForIndex(idx),
                    auditionLine: char.defaultAuditionLine,
                    status: "idle",
                  }}
                  projectId={projectId}
                  applying={applying}
                  onPatch={(patch) => patchRow(char.nodeId, patch)}
                  onSynthesize={() => void generateOne(char, idx)}
                  onApply={() => void applyForCharacters([char])}
                />
              ))}
            </div>
          )}
        </ScrollArea>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={onClose}>
            关闭
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5 text-xs"
            disabled={characters.length === 0 || busy}
            onClick={() => void applyForCharacters(characters)}
            data-batch-voice-apply-all
          >
            {applying ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3.5" />}
            应用绑定（{characters.length} 位角色）
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
