"use client";

import { ChevronDown, ChevronUp, Languages, LoaderCircle, SlidersHorizontal, Sparkles, Zap } from "lucide-react";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { ComposerQuoteState, ComposerSubmissionState } from "./use-composer-generation";
import { GEN_TYPES, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ImageSettingsPopup, ModelSelectorPopup, VideoSettingsPopup } from "./node-local-composer-popups";
import { ComposerControls, ComposerIconButton, ComposerSelectorButton, ComposerSendButton } from "./composer-shell";

export function ComposerBottomBar({
  isText, isImage, isVideo, isAudio, prompt, models, currentModel, onSwitchModel,
  showModel, setShowModel, showSettings, setShowSettings, showGenType, setShowGenType,
  imageSettings, setImageSettings, videoSettings, setVideoSettings, genType, setGenType,
  settingsLabel, onSend, onTranslate, quote, submission, estimatedCredits, canSubmit, generationTypes,
  advanced, onAdvancedChange, modelIgnoresSize = false,
}: {
  isText: boolean; isImage: boolean; isVideo: boolean; isAudio: boolean; prompt: string;
  models: ModelCatalogItem[]; currentModel: string; onSwitchModel: (modelId: string) => void;
  showModel: boolean; setShowModel: (open: boolean) => void;
  showSettings: boolean; setShowSettings: (open: boolean) => void;
  showGenType: boolean; setShowGenType: (open: boolean) => void;
  imageSettings: ImageSettings; setImageSettings: (settings: ImageSettings) => void;
  videoSettings: VideoSettings; setVideoSettings: (settings: VideoSettings) => void;
  genType: VideoGenerationType; setGenType: (value: VideoGenerationType) => void;
  settingsLabel: string | null; onSend: () => void; onTranslate?: () => void;
  /** 当前模型忽略分辨率/比例（目录 metadata.ignoresAspectRatio）。 */
  modelIgnoresSize?: boolean;
  quote: ComposerQuoteState; submission: ComposerSubmissionState; estimatedCredits: number | null; canSubmit: boolean;
  generationTypes: typeof GEN_TYPES;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
}) {
  const currentModelItem = models.find((model) => model.id === currentModel);
  const creditLabel = estimatedCredits != null ? String(estimatedCredits) : quote.status === "ready" ? String(quote.data.estimatedCredits) : "—";
  const active = submission.status === "queued" || submission.status === "running";
  const sendDisabled = !canSubmit || active;
  return (
    <ComposerControls className="relative" data-composer-bottom-bar>
      <div className="relative shrink-0">
        <ComposerSelectorButton className="min-w-[110.8px]" onClick={() => setShowModel(!showModel)} aria-label="选择模型">
          <Sparkles className="size-4 shrink-0" /><span className="max-w-[72px] truncate">{currentModelItem?.displayName ?? "选择模型"}</span>{showModel ? <ChevronUp className="size-3.5 shrink-0" /> : <ChevronDown className="size-3.5 shrink-0" />}
        </ComposerSelectorButton>
        {showModel ? <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} onClose={() => setShowModel(false)} /> : null}
      </div>
      {(isVideo || settingsLabel) ? <span className="mx-1 h-4 w-px shrink-0 bg-surface-hover" aria-hidden="true" /> : null}
      {isVideo ? <div className="relative shrink-0">
        <ComposerSelectorButton onClick={() => setShowGenType(!showGenType)} aria-label="选择视频生成类型"><span className="max-w-[72px] truncate">{generationTypes.find((type) => type.value === genType)?.label ?? "文生视频"}</span>{showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</ComposerSelectorButton>
        {showGenType ? <div className="absolute bottom-full left-0 z-50 mb-2 overflow-hidden rounded-[12px] border border-line-strong bg-surface-panel p-1 shadow-[0_12px_28px_rgba(0,0,0,.32)]">{generationTypes.map((type) => <button key={type.value} type="button" className={`block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-[12px] transition-[background-color,color,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] ${genType === type.value ? "text-sky-400" : "text-ink-muted"}`} onClick={() => { setGenType(type.value); setShowGenType(false); }}>{type.label}</button>)}</div> : null}
      </div> : null}
      {settingsLabel ? <div className="relative shrink-0">
        <ComposerSelectorButton onClick={() => setShowSettings(!showSettings)} aria-label="打开生成设置"><SlidersHorizontal className="size-3.5 shrink-0" /><span className="max-w-[110px] truncate">{settingsLabel}</span>{showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</ComposerSelectorButton>
        {showSettings && isImage ? <ImageSettingsPopup settings={imageSettings} onChange={setImageSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} ignoresSize={modelIgnoresSize} onClose={() => setShowSettings(false)} /> : null}
        {showSettings && isVideo ? <VideoSettingsPopup settings={videoSettings} onChange={setVideoSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} onClose={() => setShowSettings(false)} /> : null}
      </div> : null}
      {isAudio ? <span className="shrink-0 text-[10px] tabular-nums text-ink-floor">{prompt.length}/50000</span> : null}
      <div className="min-w-0 flex-1" />
      {quote.status === "error" ? <span className="max-w-32 truncate text-[10px] text-[#fca5a5]" role="status">{quote.error}</span> : null}
      {isText && onTranslate ? <ComposerIconButton label="翻译" onClick={onTranslate}><Languages className="size-4" /></ComposerIconButton> : null}
      <span className="flex shrink-0 items-center gap-[2px] text-ink-muted" aria-label="预计消耗积分">
        <Zap className="h-[14px] w-[10px]" />
        <span className="min-w-5 text-center text-[12px] font-normal leading-[15px] tabular-nums">{quote.status === "loading" ? <LoaderCircle className="inline-block size-3 animate-spin" /> : creditLabel}</span>
      </span>
      <ComposerSendButton label={active ? "生成中" : "发送"} disabled={sendDisabled} onClick={onSend} aria-disabled={sendDisabled} />
    </ComposerControls>
  );
}
