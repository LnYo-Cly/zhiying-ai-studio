"use client";

import { ChevronDown, ChevronUp, Languages, LoaderCircle, SlidersHorizontal, Wand2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { ComposerQuoteState, ComposerSubmissionState } from "./use-composer-generation";
import { GEN_TYPES, type ImageOptions, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ImageSettingsPopup, VideoSettingsPopup } from "./node-local-composer-popups";
import { ModelPicker } from "../model-picker/model-picker";
import { ComposerControls, ComposerIconButton, ComposerSelectorButton, ComposerSendButton } from "./composer-shell";
import { DraftModePill } from "./draft-mode-pill";
import { ModelCostOrVersionBadge } from "./model-cost-badge";

export function ComposerBottomBar({
  isImage, isVideo, isAudio, prompt, models, currentModel, onSwitchModel, modelLocked,
  showSettings, setShowSettings, showGenType, setShowGenType,
  imageSettings, setImageSettings, videoSettings, setVideoSettings, genType, setGenType,
  settingsLabel, onSend, onSendToNewNode, onTranslate, onOptimize, quote, submission, estimatedCredits, canSubmit, generationTypes,
  advanced, onAdvancedChange, modelIgnoresSize = false, imageOptions,
  draftMode = false, onDraftModeChange, draftModelName, finalCredits,
}: {
  isImage: boolean; isVideo: boolean; isAudio: boolean; prompt: string;
  models: ModelCatalogItem[]; currentModel: string; onSwitchModel: (modelId: string) => void;
  /** 风格锁模型：选择器禁用（沿用既有语义）。 */
  modelLocked?: boolean;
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
  imageOptions?: ImageOptions;
  quote: ComposerQuoteState; submission: ComposerSubmissionState; estimatedCredits: number | null; canSubmit: boolean;
  generationTypes: typeof GEN_TYPES;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
  /** 视频草稿两段式试拍开关（低分辨率/低成本预览）。 */
  draftMode?: boolean;
  onDraftModeChange?: (checked: boolean) => void;
  draftModelName?: string;
  finalCredits?: number | null;
}) {
  const currentModelItem = models.find((model) => model.id === currentModel);
  const creditLabel = estimatedCredits != null ? String(estimatedCredits) : quote.status === "ready" ? String(quote.data.estimatedCredits) : "—";
  const active = submission.status === "queued" || submission.status === "running";
  // BYOK 常驻条目凭据未就绪：发送键禁用（徽标已显「需配置密钥」），服务端提交仍硬拒绝。
  const sendDisabled = !canSubmit || active || currentModelItem?.credentialReady === false;
  return (
    <ComposerControls className="relative flex-wrap gap-y-1.5 py-1.5 sm:h-auto sm:min-h-8 sm:py-1" data-composer-bottom-bar>
      <ModelPicker models={models} currentModel={currentModel} onSelect={onSwitchModel} disabled={modelLocked} />
      {/* 所选模型成本印面：有价显积分成本，无价降级版本徽标（Neowow §3.2 + LibTV §5.3）。 */}
      <ModelCostOrVersionBadge model={currentModelItem} />
      {(isVideo || settingsLabel) ? <span className="mx-1 h-4 w-px shrink-0 bg-surface-hover" aria-hidden="true" /> : null}
      {isVideo ? <Popover open={showGenType} onOpenChange={setShowGenType}>
        <PopoverTrigger render={<ComposerSelectorButton className="text-[12px]" aria-label="选择视频生成类型" />}>
          <span className="max-w-[72px] truncate">{generationTypes.find((type) => type.value === genType)?.label ?? "文生视频"}</span>{showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-auto p-1">
          {generationTypes.map((type) => <button key={type.value} type="button" className={`block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-[12px] transition-[background-color,color,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] ${genType === type.value ? "text-accent-info" : "text-ink-muted"}`} onClick={() => { setGenType(type.value); setShowGenType(false); }}>{type.label}</button>)}
        </PopoverContent>
      </Popover> : null}
      {settingsLabel ? <Popover open={showSettings} onOpenChange={setShowSettings}>
        <PopoverTrigger render={<ComposerSelectorButton className="text-[12px]" aria-label="参数" />}>
          <SlidersHorizontal className="size-3.5 shrink-0" /><span>参数</span><span className="max-w-[96px] truncate text-ink-floor">{settingsLabel}</span>{showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </PopoverTrigger>
        {/* Portal 出壳：设置面板不再被 Composer 固定高度/overflow-hidden 裁切 */}
        <PopoverContent side="top" align="start" className="w-auto p-1">
          {isImage ? <ImageSettingsPopup settings={imageSettings} onChange={setImageSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} ignoresSize={modelIgnoresSize} options={imageOptions} /> : null}
          {isVideo ? <VideoSettingsPopup settings={videoSettings} onChange={setVideoSettings} advanced={advanced} onAdvancedChange={onAdvancedChange} /> : null}
        </PopoverContent>
      </Popover> : null}
      {isVideo && onDraftModeChange ? (
        <DraftModePill
          checked={draftMode}
          onCheckedChange={onDraftModeChange}
          draftModelName={draftModelName}
          draftCredits={estimatedCredits}
          finalCredits={finalCredits}
          disabled={active}
        />
      ) : null}
      {isAudio ? <span className="shrink-0 text-[10px] tabular-nums text-ink-floor">{prompt.length}/50000</span> : null}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {quote.status === "error" ? <span className="max-w-32 truncate text-[10px] text-accent-danger" role="status">{quote.error}</span> : null}
        {onTranslate ? <ComposerIconButton label="翻译" onClick={onTranslate}><Languages className="size-3.5" /></ComposerIconButton> : null}
        {onOptimize ? <ComposerIconButton label="优化提示词" onClick={onOptimize}><Wand2 className="size-3.5" /></ComposerIconButton> : null}
        <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--color-ink)_5%,transparent)] py-0.5 pl-2.5 pr-0.5">
          <span className="flex items-center whitespace-nowrap text-[11px] font-semibold tabular-nums text-ink-muted" aria-label="预计消耗积分">
            {quote.status === "loading" ? <LoaderCircle className="size-3 animate-spin" /> : <>{creditLabel}&nbsp;积分</>}
          </span>
          <ComposerSendButton label={active ? "生成中" : "发送"} disabled={sendDisabled} onClick={onSend} aria-disabled={sendDisabled} className="rounded-full sm:size-7">
            {active ? <LoaderCircle className="size-3 animate-spin" /> : undefined}
          </ComposerSendButton>
          {onSendToNewNode ? <Popover>
            <PopoverTrigger render={<button type="button" aria-label="生成落点选项" title="生成落点选项" disabled={sendDisabled} className="grid size-7 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-ink/10 hover:text-ink focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40" />}>
              <ChevronDown className="size-3" />
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-auto p-1">
              <button type="button" className="block w-full whitespace-nowrap rounded-lg px-3.5 py-2 text-left text-[12px] text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]" onClick={onSendToNewNode}>生成到新节点（保留原节点）</button>
            </PopoverContent>
          </Popover> : null}
        </span>
      </div>
    </ComposerControls>
  );
}
