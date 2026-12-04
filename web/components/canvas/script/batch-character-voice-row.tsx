"use client";

import { Check, Loader2, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { CHARACTER_VOICE_PRESETS, voiceBindingLabel } from "@/lib/zhiying/character-studio";
import { VOICE_PRESET_LABELS, type BatchVoiceCharacterItem } from "./batch-character-voice-utils";

export type BatchVoiceRowDraft = {
  voice: string;
  auditionLine: string;
  status: "idle" | "generating" | "ready" | "error";
  audioSrc?: string;
  error?: string;
};

/** 批量角色配声线弹窗中的单角色配置行：绑定徽标、音色预设、试听台词、试听播放器与单行应用。 */
export function BatchCharacterVoiceRow({
  char,
  row,
  projectId,
  applying,
  onPatch,
  onSynthesize,
  onApply,
}: {
  char: BatchVoiceCharacterItem;
  row: BatchVoiceRowDraft;
  projectId?: string;
  applying: boolean;
  onPatch: (patch: Partial<BatchVoiceRowDraft>) => void;
  onSynthesize: () => void;
  onApply: () => void;
}) {
  const boundLabel = voiceBindingLabel(char.currentBinding);
  const isBound = Boolean(boundLabel);

  return (
    <div
      className="space-y-2 rounded-xl border border-line-soft bg-surface-node/50 p-2.5 transition-colors hover:border-line"
      data-batch-voice-row={char.nodeId}
    >
      <div className="flex flex-wrap items-center gap-2">
        {char.previewUrl ? (
          <DeliveryImage
            src={char.previewUrl}
            projectId={projectId}
            alt={char.name}
            className="size-8 shrink-0 rounded-full object-cover ring-1 ring-line-strong"
          />
        ) : (
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line-soft bg-surface-deep text-[11px] font-bold text-ink-muted">
            {char.name.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-bold text-ink">{char.name}</span>
            {isBound ? (
              <Badge className="gap-1 bg-accent-success/15 text-[10px] text-accent-success" data-voice-status="bound">
                <Check className="size-2.5" />已绑定 · {boundLabel}
              </Badge>
            ) : (
              <Badge variant="outline" className="border-accent-warning/40 text-[10px] text-accent-warning" data-voice-status="unbound">
                未绑定
              </Badge>
            )}
          </div>
        </div>
        <Select value={row.voice} onValueChange={(v) => { if (v) onPatch({ voice: v }); }}>
          <SelectTrigger size="sm" className="h-7 w-40 text-[11px]" aria-label={`${char.name} 音色预设`}>
            <SelectValue>{(v: string | null) => (v && VOICE_PRESET_LABELS[v]) || v || "选择音色"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CHARACTER_VOICE_PRESETS.map((preset) => (
              <SelectItem key={preset} value={preset} className="text-[11px]">
                {VOICE_PRESET_LABELS[preset] ?? preset}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 border-line px-2 text-[11px] text-ink-soft hover:bg-surface-hover hover:text-ink"
          disabled={row.status === "generating" || applying}
          onClick={onSynthesize}
          data-batch-voice-synth={char.nodeId}
        >
          {row.status === "generating" ? <Loader2 className="size-3 animate-spin" /> : <Volume2 className="size-3" />}
          {row.status === "generating" ? "合成中…" : row.audioSrc ? "重听" : "生成试听"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 px-2.5 text-[11px]"
          disabled={applying || row.status === "generating"}
          onClick={onApply}
          data-batch-voice-apply-one={char.nodeId}
        >
          应用绑定
        </Button>
      </div>

      <input
        type="text"
        value={row.auditionLine}
        onChange={(e) => onPatch({ auditionLine: e.target.value })}
        placeholder="输入试听台词…"
        aria-label={`${char.name} 试听台词`}
        className="w-full rounded-md border border-line-soft bg-surface-deep px-2.5 py-1.5 text-[11px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
        data-batch-voice-line={char.nodeId}
      />

      {row.error ? (
        <p role="alert" className="text-[11px] text-accent-danger" data-batch-voice-error={char.nodeId}>
          {row.error}
        </p>
      ) : null}

      {row.audioSrc ? (
        <audio
          key={row.audioSrc}
          src={row.audioSrc}
          controls
          className="h-8 w-full rounded-md"
          data-batch-voice-audio={char.nodeId}
        />
      ) : null}
    </div>
  );
}
