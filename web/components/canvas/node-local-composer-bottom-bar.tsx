"use client";

import { ChevronDown, ChevronUp, Ellipsis, Languages, LoaderCircle, SlidersHorizontal, Sparkles, Wand2, Zap } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCatalogScope } from "@/lib/zhiying/studio-agent/model-catalog";
import type { ComposerQuoteState, ComposerSubmissionState } from "./use-composer-generation";
import { GEN_TYPES, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ImageSettingsPopup, ModelSelectorPopup, VideoSettingsPopup } from "./node-local-composer-popups";
import { ComposerControls, ComposerIconButton, ComposerSelectorButton, ComposerSendButton } from "./composer-shell";
import { ModelByokBadge, ModelCredentialMissingBadge } from "./model-cost-badge";
import { useState } from "react";

export function ComposerBottomBar({
  isImage, isVideo, isAudio, prompt, models, currentModel, onSwitchModel,
  showModel, setShowModel, showSettings, setShowSettings, showGenType, setShowGenType,
  imageSettings, setImageSettings, videoSettings, setVideoSettings, genType, setGenType,
  settingsLabel, onSend, onSendToNewNode, onTranslate, onOptimize, quote, submission, estimatedCredits, canSubmit, generationTypes,
  advanced, onAdvancedChange, modelIgnoresSize = false,
}: {
  isImage: boolean; isVideo: boolean; isAudio: boolean; prompt: string;
  models: ModelCatalogItem[]; currentModel: string; onSwitchModel: (modelId: string) => void;
  showModel: boolean; setShowModel: (open: boolean) => void;
  showSettings: boolean; setShowSettings: (open: boolean) => void;
  showGenType: boolean; setShowGenType: (open: boolean) => void;
  imageSettings: ImageSettings; setImageSettings: (settings: ImageSettings) => void;
  videoSettings: VideoSettings; setVideoSettings: (settings: VideoSettings) => void;
  genType: VideoGenerationType; setGenType: (value: VideoGenerationType) => void;
  settingsLabel: string | null; onSend: () => void;
  /** 落点二级动作（dec_1DE650D7）：结果派生到新结果节点，源节点保留。 */
  onSendToNewNode?: () => void; onTranslate?: () => void; onOptimize?: () => void;
  /** 当前模型忽略分辨率/比例（目录 metadata.ignoresAspectRatio）。 */
  modelIgnoresSize?: boolean;
  quote: ComposerQuoteState; submission: ComposerSubmissionState; estimatedCredits: number | null; canSubmit: boolean;
  generationTypes: typeof GEN_TYPES;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const currentModelItem = models.find((model) => model.id === currentModel);
  const creditLabel = estimatedCredits != null ? String(estimatedCredits) : quote.status === "ready" ? String(quote.data.estimatedCredits) : "—";
  const active = submission.status === "queued" || submission.status === "running";
  // BYOK 常驻条目凭据未就绪：发送键禁用（徽标已显「需配置密钥」），服务端提交仍硬拒绝。
  const sendDisabled = !canSubmit || active || currentModelItem?.credentialReady === false;
  // 积分单显：⚡ 一处（报价/目录成本）；用户域模型改显密钥徽标（非积分语义）。
  const userScope = currentModelItem ? modelCatalogScope(currentModelItem) === "user" : false;
  const menuItemClass = "flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]";
  return (
    <ComposerControls className="relative" data-composer-bottom-bar>
      <Popover open={showModel} onOpenChange={setShowModel}>
        <PopoverTrigger render={<ComposerSelectorButton className="min-w-[110.8px]" aria-label="选择模型" />}>
          <Sparkles className="size-4 shrink-0" /><span className="max-w-[72px] truncate">{currentModelItem?.displayName ?? "选择模型"}</span>{showModel ? <ChevronUp className="size-3.5 shrink-0" /> : <ChevronDown className="size-3.5 shrink-0" />}
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-auto p-1">
          <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} />
        </PopoverContent>
      </Popover>
      {isVideo ? <Popover open={showGenType} onOpenChange={setShowGenType}>
        <PopoverTrigger render={<ComposerSelectorButton aria-label="选择视频生成类型" />}>
          <span className="max-w-[72px] truncate">{generationTypes.find((type) => type.value === genType)?.label ?? "文生视频"}</span>{showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-auto p-1">
          {generationTypes.map((type) => <button key={type.value} type="button" className={`block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-xs transition-[background-color,color,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] ${genType === type.value ? "text-accent-info" : "text-ink-muted"}`} onClick={() => { setGenType(type.value); setShowGenType(false); }}>{type.label}</button>)}
        </PopoverContent>
      </Popover> : null}
      {settingsLabel ? <Popover open={showSettings} onOpenChange={setShowSettings}>
        <PopoverTrigger render={<ComposerSelectorButton aria-label="参数" />}>
          <SlidersHorizontal className="size-3.5 shrink-0" /><span>参数</span><span className="max-w-[96px] truncate text-ink-floor">{settingsLabel}</span>{showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </PopoverTrigger>
        {/* Portal 出壳：设置面板不再被 Composer 固定高度/overflow-hidden 裁切 */}
        <PopoverContent side="top" align="start" className="w-auto p-1">
          {isImage ? <ImageSettingsPopup settings={imageSettings} onChange={setImageSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} ignoresSize={modelIgnoresSize} /> : null}
          {isVideo ? <VideoSettingsPopup settings={videoSettings} onChange={setVideoSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} /> : null}
        </PopoverContent>
      </Popover> : null}
      {isAudio ? <span className="shrink-0 text-xs tabular-nums text-ink-floor">{prompt.length}/50000</span> : null}
      <div className="min-w-0 flex-1" />
      {quote.status === "error" ? <span className="max-w-32 truncate text-xs text-accent-danger" role="status">{quote.error}</span> : null}
      {(onTranslate || onOptimize) ? (
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger render={<ComposerIconButton label="更多操作" />}>
            <Ellipsis className="size-4" />
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-auto p-1" data-composer-more-menu>
            {onTranslate ? <button type="button" className={menuItemClass} onClick={() => { setMoreOpen(false); onTranslate(); }}><Languages className="size-3.5" />翻译提示词</button> : null}
            {onOptimize ? <button type="button" className={menuItemClass} onClick={() => { setMoreOpen(false); onOptimize(); }}><Wand2 className="size-3.5" />优化提示词</button> : null}
          </PopoverContent>
        </Popover>
      ) : null}
      {userScope && currentModelItem ? (
        currentModelItem.credentialReady === false ? <ModelCredentialMissingBadge /> : <ModelByokBadge />
      ) : (
        <span className="flex shrink-0 items-center gap-[2px] text-ink-muted" aria-label="预计消耗积分">
          <Zap className="h-[14px] w-[10px]" />
          <span className="min-w-5 text-center text-[12px] font-normal leading-[15px] tabular-nums">{quote.status === "loading" ? <LoaderCircle className="inline-block size-3 animate-spin" /> : creditLabel}</span>
        </span>
      )}
      <span className="flex shrink-0 items-center">
        <ComposerSendButton label={active ? "生成中" : "发送"} disabled={sendDisabled} onClick={onSend} aria-disabled={sendDisabled} className={onSendToNewNode ? "sm:rounded-r-md" : undefined} />
        {onSendToNewNode ? <Popover>
          <PopoverTrigger render={<button type="button" aria-label="生成落点选项" title="生成落点选项" disabled={sendDisabled} className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-primary text-primary-foreground shadow-sm transition-[background-color,opacity,transform] duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 sm:size-8 sm:rounded-l-md sm:-ml-px" />}>
            <ChevronDown className="size-3" />
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-auto p-1">
            <button type="button" className="block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-xs text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]" onClick={onSendToNewNode}>生成到新节点（保留原节点）</button>
          </PopoverContent>
        </Popover> : null}
      </span>
    </ComposerControls>
  );
}
