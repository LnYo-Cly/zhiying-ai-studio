"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Sparkles, UserRound } from "lucide-react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { groupModelCatalog, modelCredentialReady } from "@/lib/zhiying/studio-agent/model-catalog";
import { ModelCostBadge, ModelVersionBadge } from "./model-cost-badge";
import {
  IMAGE_RATIOS,
  VIDEO_QUALITIES,
  VIDEO_RATIOS,
  type ImageSettings,
  type VideoSettings,
} from "./node-local-composer-types";

export const optionButtonClass = (active: boolean) =>
  `rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition ${
    active
      ? "border-ink/15 bg-ink/10 text-ink"
      : "border-line-soft bg-surface-hover text-ink-soft hover:bg-surface-hover"
  }`;

/** 比例图示组（LibTV §G12）：小方框直观标示长宽比，Auto 用 A 字母。 */
const RATIO_DIMS: Record<string, [number, number]> = {
  "16:9": [16, 9],
  "9:16": [9, 16],
  "1:1": [12, 12],
  "3:4": [9, 12],
  "4:3": [12, 9],
  "21:9": [16, 7],
};

function RatioButton({ ratio, active, disabled, onClick }: {
  ratio: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const dims = RATIO_DIMS[ratio];
  return (
    <button
      type="button"
      disabled={disabled}
      title={ratio === "Auto" ? "自动" : ratio}
      className={`${optionButtonClass(active)} flex w-12 flex-col items-center gap-1 px-1.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-40`}
      onClick={onClick}
    >
      <span className="flex h-4 items-center justify-center" aria-hidden="true">
        {dims
          ? <span className="block rounded-[2px] border-[1.5px] border-current" style={{ width: dims[0], height: dims[1] }} />
          : <span className="text-[10px] font-bold leading-none">A</span>}
      </span>
      <span className="text-[10px] font-normal leading-none">{ratio === "Auto" ? "自动" : ratio}</span>
    </button>
  );
}

export function ModelSelectorPopup({ models, currentModel, onSelect }: {
  models: ModelCatalogItem[];
  currentModel: string;
  onSelect: (id: string) => void;
}) {
  const grouped = groupModelCatalog(models.filter((model) => model.enabled));
  return (
    <div className="min-w-[200px] overflow-hidden rounded-xl border border-line-soft bg-surface-panel p-1 shadow-pop">
      <ModelGroup label="官方模型" icon={Sparkles} models={grouped.official} currentModel={currentModel} onSelect={onSelect} />
      <ModelGroup label="我的模型" icon={UserRound} models={grouped.user} currentModel={currentModel} onSelect={onSelect} emptyContent={<ByokEmptyHint />} />
    </div>
  );
}

/** 「我的模型」空态：BYOK 入口指到设置页凭据配置。 */
function ByokEmptyHint() {
  return (
    <p className="px-2.5 py-2 text-[11px] text-ink-floor">
      暂无我的模型 ·{" "}
      <Link href="/settings" className="text-ink-soft underline underline-offset-2 transition hover:text-ink">
        接入自己的密钥
      </Link>
    </p>
  );
}

function ModelGroup({ label, icon: Icon, models, currentModel, onSelect, emptyContent }: {
  label: string;
  icon: typeof Sparkles;
  models: ModelCatalogItem[];
  currentModel: string;
  onSelect: (id: string) => void;
  emptyContent?: ReactNode;
}) {
  return (
    <section className="py-1" aria-label={label}>
      <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-floor">{label}</p>
      {models.length ? models.map((model) => (
        modelCredentialReady(model) ? (
          <button key={model.id} type="button" className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] transition hover:bg-surface-hover ${currentModel === model.id ? "text-ink" : "text-ink-muted"}`} onClick={() => onSelect(model.id)}>
            <Icon className="size-3.5 shrink-0 text-ink-floor" />
            <span className="flex-1 truncate">{model.displayName}</span>
            <ModelVersionBadge model={model} />
            <ModelCostBadge model={model} />
            {typeof model.metadata?.estimatedSeconds === "number" ? <span className="shrink-0 text-[10px] text-ink-floor">{model.metadata.estimatedSeconds}s</span> : null}
          </button>
        ) : (
          /* BYOK 常驻条目凭据未就绪：可见不可选，行内 CTA 引导去设置页配置密钥。 */
          <div key={model.id} aria-disabled="true" title="该模型需要先在设置页配置平台密钥" className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink-floor opacity-60">
            <Icon className="size-3.5 shrink-0 text-ink-floor" />
            <span className="flex-1 truncate">{model.displayName}</span>
            <ModelVersionBadge model={model} />
            <ModelCostBadge model={model} />
            <Link href="/settings" className="shrink-0 text-[10px] text-accent-info underline underline-offset-2 transition hover:opacity-80">去设置页配置密钥</Link>
          </div>
        )
      )) : emptyContent ?? null}
    </section>
  );
}

export function ImageSettingsPopup({ settings, onChange, advanced, onAdvancedChange, ignoresSize = false }: {
  settings: ImageSettings;
  onChange: (settings: ImageSettings) => void;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
  /** 该模型忽略分辨率/比例时禁用对应控件，避免假开关。 */
  ignoresSize?: boolean;
}) {
  return (
    <div className="w-72 rounded-xl border border-line-soft bg-surface-panel p-3.5 shadow-pop">
      {/* 该模型忽略分辨率/比例（真机实测），因此禁用并说明，不做假开关。 */}
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">
        分辨率{ignoresSize ? <span className="normal-case tracking-normal text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex gap-1.5">{(["1k", "2k", "4k"] as const).map((resolution) => <button key={resolution} type="button" disabled={ignoresSize} className={`${optionButtonClass(settings.resolution === resolution)} disabled:cursor-not-allowed disabled:opacity-40`} onClick={() => onChange({ ...settings, resolution })}>{resolution.toUpperCase()}</button>)}</div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">
        比例{ignoresSize ? <span className="normal-case tracking-normal text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">{IMAGE_RATIOS.map((ratio) => <RatioButton key={ratio} ratio={ratio} active={settings.ratio === ratio} disabled={ignoresSize} onClick={() => onChange({ ...settings, ratio })} />)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">生成数量</p>
      <div className="mb-3 flex gap-1.5">{([1, 2, 4] as const).map((count) => <button key={count} type="button" className={optionButtonClass(settings.count === count)} onClick={() => onChange({ ...settings, count })}>{count}张</button>)}</div>
      {/* 参考强度（图生图遵循度，即梦式 0~100）：默认不传（渠道默认），拖动即启用。 */}
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">参考强度（图生图）</p>
      <div className="mb-3 flex items-center gap-2">
        <input
          type="range" min={0} max={100} step={1} value={settings.referenceStrength ?? 50}
          onChange={(event) => onChange({ ...settings, referenceStrength: Number(event.target.value) })}
          aria-label="参考强度" className="flex-1 accent-accent-info"
        />
        <span className="w-9 text-right text-[11px] tabular-nums text-ink-soft">{settings.referenceStrength ?? "默认"}</span>
        {settings.referenceStrength != null ? (
          <button type="button" className="rounded px-1 text-[11px] font-bold text-ink-floor transition hover:bg-surface-hover hover:text-ink" onClick={() => onChange({ ...settings, referenceStrength: undefined })}>重置</button>
        ) : null}
      </div>
      {advanced && onAdvancedChange ? <AdvancedSettingsBlock advanced={advanced} onChange={onAdvancedChange} /> : null}
    </div>
  );
}

export function VideoSettingsPopup({ settings, onChange, advanced, onAdvancedChange }: {
  settings: VideoSettings;
  onChange: (settings: VideoSettings) => void;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
}) {
  return (
    <div className="w-80 rounded-xl border border-line-soft bg-surface-panel p-3.5 shadow-pop">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">比例</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{VIDEO_RATIOS.map((ratio) => <RatioButton key={ratio} ratio={ratio} active={settings.ratio === ratio} onClick={() => onChange({ ...settings, ratio })} />)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">清晰度</p>
      <div className="mb-3 flex gap-1.5">{VIDEO_QUALITIES.map((quality) => <button key={quality} type="button" className={optionButtonClass(settings.quality === quality)} onClick={() => onChange({ ...settings, quality })}>{quality.toUpperCase()}</button>)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">视频时长</p>
      <div className="mb-3 flex items-center gap-3"><input type="range" min={1} max={10} step={1} value={settings.durationSeconds} onChange={(event) => onChange({ ...settings, durationSeconds: Number(event.target.value) })} className="flex-1 accent-accent-info" /><span className="w-7 text-right text-[11px] text-ink-soft">{settings.durationSeconds}s</span></div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">生成音频</p>
      <div className="mb-3 flex gap-1.5"><button type="button" className={optionButtonClass(settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: true })}>开启</button><button type="button" className={optionButtonClass(!settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: false })}>关闭</button></div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">生成数量</p>
      <div className="mb-3 flex gap-1.5">{([1, 2, 4] as const).map((count) => <button key={count} type="button" className={optionButtonClass(settings.count === count)} onClick={() => onChange({ ...settings, count })}>{count}个</button>)}</div>
      {advanced && onAdvancedChange ? <AdvancedSettingsBlock advanced={advanced} onChange={onAdvancedChange} /> : null}
    </div>
  );
}

function AdvancedSettingsBlock({ advanced, onChange }: {
  advanced: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onChange: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
}) {
  return (
    <div className="mt-3 border-t border-line-soft pt-3" data-composer-advanced-settings>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">高级设置</p>
      <label className="mb-2 flex cursor-pointer items-center justify-between gap-2 text-[12px] text-ink-soft">
        <span>自动校验素材</span>
        <input type="checkbox" className="size-3.5 accent-accent-info" checked={advanced.autoValidateAssets} onChange={(event) => onChange({ ...advanced, autoValidateAssets: event.target.checked })} />
      </label>
      <label className="flex cursor-pointer items-center justify-between gap-2 text-[12px] text-ink-soft">
        <span>智能引用 AutoLink</span>
        <input type="checkbox" className="size-3.5 accent-accent-info" checked={advanced.autoLinkReferences} onChange={(event) => onChange({ ...advanced, autoLinkReferences: event.target.checked })} />
      </label>
    </div>
  );
}
