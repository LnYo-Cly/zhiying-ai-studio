"use client";

import { ArrowUp, ChevronDown, ChevronUp, Languages, SlidersHorizontal, Sparkles } from "lucide-react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { GEN_TYPES, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ImageSettingsPopup, ModelSelectorPopup, VideoSettingsPopup } from "./node-local-composer-popups";

const selectorButtonClass = "flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] text-[#9ca0a8] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]";

export function ComposerBottomBar({
  isText, isImage, isVideo, isAudio, prompt, models, currentModel, onSwitchModel,
  showModel, setShowModel, showSettings, setShowSettings, showGenType, setShowGenType,
  imageSettings, setImageSettings, videoSettings, setVideoSettings, genType, setGenType,
  settingsLabel, onSend,
}: {
  isText: boolean; isImage: boolean; isVideo: boolean; isAudio: boolean; prompt: string;
  models: ModelCatalogItem[]; currentModel: string; onSwitchModel: (modelId: string) => void;
  showModel: boolean; setShowModel: (open: boolean) => void;
  showSettings: boolean; setShowSettings: (open: boolean) => void;
  showGenType: boolean; setShowGenType: (open: boolean) => void;
  imageSettings: ImageSettings; setImageSettings: (settings: ImageSettings) => void;
  videoSettings: VideoSettings; setVideoSettings: (settings: VideoSettings) => void;
  genType: VideoGenerationType;
  setGenType: (value: VideoGenerationType) => void;
  settingsLabel: string | null; onSend: () => void;
}) {
  const currentModelItem = models.find((model) => model.id === currentModel);
  return (
    <div className="relative flex h-8 items-center gap-1 px-2">
      <div className="relative shrink-0">
        <button type="button" className={`${selectorButtonClass} min-w-[110.8px]`} onClick={() => setShowModel(!showModel)}>
          <Sparkles className="size-3.5 shrink-0" /><span className="max-w-[72px] truncate">{currentModelItem?.displayName ?? currentModel}</span>{showModel ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </button>
        {showModel ? <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} onClose={() => setShowModel(false)} /> : null}
      </div>
      {(isVideo || settingsLabel) ? <span className="h-3.5 w-px shrink-0 bg-[#2a2c30]" /> : null}
      {isVideo ? <div className="relative shrink-0">
        <button type="button" className={selectorButtonClass} onClick={() => setShowGenType(!showGenType)}><span className="max-w-[56px] truncate">{GEN_TYPES.find((type) => type.value === genType)?.label ?? "文生视频"}</span>{showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</button>
        {showGenType ? <div className="absolute bottom-full left-0 z-50 mb-2 overflow-hidden rounded-xl border border-[#2a2c30] bg-[#18191b] shadow-xl">{GEN_TYPES.map((type) => <button key={type.value} type="button" className={`block w-full whitespace-nowrap px-3.5 py-2 text-left text-[12px] transition hover:bg-[#2a2c30] ${genType === type.value ? "text-sky-400" : "text-[#9ca0a8]"}`} onClick={() => { setGenType(type.value); setShowGenType(false); }}>{type.label}</button>)}</div> : null}
      </div> : null}
      {settingsLabel ? <div className="relative shrink-0">
        <button type="button" className={selectorButtonClass} onClick={() => setShowSettings(!showSettings)}><SlidersHorizontal className="size-3.5 shrink-0" /><span className="max-w-[110px] truncate">{settingsLabel}</span>{showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}</button>
        {showSettings && isImage ? <ImageSettingsPopup settings={imageSettings} onChange={setImageSettings} onClose={() => setShowSettings(false)} /> : null}
        {showSettings && isVideo ? <VideoSettingsPopup settings={videoSettings} onChange={setVideoSettings} onClose={() => setShowSettings(false)} /> : null}
      </div> : null}
      {isAudio ? <span className="shrink-0 text-[10px] text-[#5f646d]">{prompt.length}/50000</span> : null}
      <div className="min-w-0 flex-1" />
      <button type="button" className="grid size-8 shrink-0 place-items-center rounded-lg text-[#9ca0a8] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => undefined} aria-label="翻译" title="翻译"><Languages className="size-4" /></button>
      <span className="shrink-2 text-[11px] tabular-nums text-[#9ca0a8]" aria-label="消耗积分">6</span>
      {isText ? <button type="button" disabled className="grid size-8 shrink-0 place-items-center rounded-[12px] bg-white text-[#18181b] opacity-50" aria-label="发送" aria-disabled="true"><ArrowUp className="size-4" /></button> : <button type="button" disabled={prompt.trim() === ""} className="grid size-8 shrink-0 place-items-center rounded-[12px] bg-white text-[#18181a] shadow-sm transition hover:bg-zinc-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white" onClick={onSend} aria-label="生成" aria-disabled={prompt.trim() === ""}><ArrowUp className="size-4" /></button>}
    </div>
  );
}
