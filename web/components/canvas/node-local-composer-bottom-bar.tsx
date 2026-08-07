"use client";

import { ArrowUp, ChevronDown, ChevronUp, Languages, LoaderCircle, SlidersHorizontal, Sparkles, Zap } from "lucide-react";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { ComposerQuoteState, ComposerSubmissionState } from "./use-composer-generation";
import { GEN_TYPES, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ImageSettingsPopup, ModelSelectorPopup, VideoSettingsPopup } from "./node-local-composer-popups";

const selectorClass = "flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] text-[#9ca0a8] transition-[background-color,color,transform] duration-150 hover:bg-[#2a2c30] hover:text-[#d9dadd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]";

export function ComposerBottomBar({
  isText, isImage, isVideo, isAudio, prompt, models, currentModel, onSwitchModel,
  showModel, setShowModel, showSettings, setShowSettings, showGenType, setShowGenType,
  imageSettings, setImageSettings, videoSettings, setVideoSettings, genType, setGenType,
  settingsLabel, onSend, onTranslate, quote, submission, estimatedCredits, canSubmit, generationTypes,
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
  quote: ComposerQuoteState; submission: ComposerSubmissionState; estimatedCredits: number | null; canSubmit: boolean;
  generationTypes: typeof GEN_TYPES;
}) {
  const currentModelItem = models.find((model) => model.id === currentModel);
  const creditLabel = estimatedCredits != null ? String(estimatedCredits) : quote.status === "ready" ? String(quote.data.estimatedCredits) : "—";
  const active = submission.status === "queued" || submission.status === "running";
  const sendDisabled = !canSubmit || active;
  return (
    <div className="relative flex h-8 items-center gap-1 px-2" data-composer-bottom-bar>
      <div className="relative shrink-0">
        <button type="button" className={`${selectorClass} min-w-[110.8px] text-[13px]`} onClick={() => setShowModel(!showModel)} aria-label="选择模型">
          <Sparkles className="size-4 shrink-0" /><span className="max-w-[72px] truncate">{currentModelItem?.displayName ?? "选择模型"}</span>{showModel ? <ChevronUp className="size-3.5 shrink-0" /> : <ChevronDown className="size-3.5 shrink-0" />}
        </button>
        {showModel ? <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} onClose={() => setShowModel(false)} /> : null}
      </div>
      {(isVideo || settingsLabel) ? <span className="mx-1 h-4 w-px shrink-0 bg-[#363636]" aria-hidden="true" /> : null}
      {isVideo ? <div className="relative shrink-0">
        <button type="button" className={selectorClass} onClick={() => setShowGenType(!showGenType)} aria-label="选择视频生成类型"><span className="max-w-[72px] truncate">{generationTypes.find((type) => type.value === genType)?.label ?? "文生视频"}</span>{showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</button>
        {showGenType ? <div className="absolute bottom-full left-0 z-50 mb-2 overflow-hidden rounded-[12px] border border-[#363636] bg-[#18191b] p-1 shadow-[0_12px_28px_rgba(0,0,0,.32)]">{generationTypes.map((type) => <button key={type.value} type="button" className={`block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-[12px] transition-[background-color,color,transform] duration-150 hover:bg-[#2a2c30] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] ${genType === type.value ? "text-sky-400" : "text-[#9ca0a8]"}`} onClick={() => { setGenType(type.value); setShowGenType(false); }}>{type.label}</button>)}</div> : null}
      </div> : null}
      {settingsLabel ? <div className="relative shrink-0">
        <button type="button" className={selectorClass} onClick={() => setShowSettings(!showSettings)} aria-label="打开生成设置"><SlidersHorizontal className="size-3.5 shrink-0" /><span className="max-w-[110px] truncate">{settingsLabel}</span>{showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</button>
        {showSettings && isImage ? <ImageSettingsPopup settings={imageSettings} onChange={setImageSettings} onClose={() => setShowSettings(false)} /> : null}
        {showSettings && isVideo ? <VideoSettingsPopup settings={videoSettings} onChange={setVideoSettings} onClose={() => setShowSettings(false)} /> : null}
      </div> : null}
      {isAudio ? <span className="shrink-0 text-[10px] tabular-nums text-[#5f646d]">{prompt.length}/50000</span> : null}
      <div className="min-w-0 flex-1" />
      {quote.status === "error" ? <span className="max-w-32 truncate text-[10px] text-[#fca5a5]" role="status">{quote.error}</span> : null}
      {isText && onTranslate ? <button type="button" className="grid size-8 shrink-0 place-items-center rounded-lg text-[#9ca0a8] transition-[background-color,color,transform] duration-150 hover:bg-[#2a2c30] hover:text-[#d9dadd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]" onClick={onTranslate} aria-label="翻译" title="翻译"><Languages className="size-4" /></button> : null}
      <span className="flex shrink-0 items-center gap-[2px] text-[#9ca0a8]" aria-label="预计消耗积分">
        <Zap className="h-[14px] w-[10px]" />
        <span className="min-w-5 text-center text-[12px] font-normal leading-[15px] tabular-nums">{quote.status === "loading" ? <LoaderCircle className="inline-block size-3 animate-spin" /> : creditLabel}</span>
      </span>
      <button type="button" disabled={sendDisabled} className="grid size-8 shrink-0 place-items-center rounded-[12px] bg-white text-[#18181b] shadow-sm transition-[background-color,opacity,transform] duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white" onClick={onSend} aria-label={active ? "生成中" : "发送"} aria-disabled={sendDisabled}>
        <ArrowUp className="size-3" />
      </button>
    </div>
  );
}
