"use client";

import {
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  VIDEO_QUALITIES,
  VIDEO_RATIOS,
  type ImageOptions,
  type ImageSettings,
  type VideoSettings,
} from "./node-local-composer-types";

export const optionButtonClass = (active: boolean) =>
  `rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition ${
    active
      ? "border-canvas-emphasis/55 bg-ink/10 text-ink"
      : "border-line-soft bg-surface-input/70 text-ink-soft hover:border-line hover:bg-surface-hover hover:text-ink"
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
      aria-pressed={active}
      title={ratio === "Auto" ? "自动" : ratio}
      className={`${optionButtonClass(active)} flex w-12 flex-col items-center gap-1 px-1.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-40`}
      onClick={onClick}
    >
      <span className="flex h-4 items-center justify-center" aria-hidden="true">
        {dims
          ? <span className="block rounded-[2px] border-[1.5px] border-current" style={{ width: dims[0], height: dims[1] }} />
          : <span className="text-[11px] font-bold leading-none">A</span>}
      </span>
      <span className="text-[11px] font-normal leading-none">{ratio === "Auto" ? "自动" : ratio}</span>
    </button>
  );
}

export function ImageSettingsPopup({ settings, onChange, advanced, onAdvancedChange, ignoresSize = false, options = { ratios: IMAGE_RATIOS, resolutions: IMAGE_RESOLUTIONS } }: {
  settings: ImageSettings;
  onChange: (settings: ImageSettings) => void;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
  /** 该模型忽略分辨率/比例时禁用对应控件，避免假开关。 */
  ignoresSize?: boolean;
  /** 当前模型声明的可选值（imageOptions）。 */
  options?: ImageOptions;
}) {
  return (
    <div className="w-72 rounded-xl border border-line-soft bg-surface-panel p-3.5 shadow-pop">
      {/* 该模型忽略分辨率/比例（真机实测），因此禁用并说明，不做假开关。 */}
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
        分辨率{ignoresSize ? <span className="text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex gap-1.5">{options.resolutions.map((resolution) => <button key={resolution} type="button" disabled={ignoresSize} aria-pressed={settings.resolution === resolution} className={`${optionButtonClass(settings.resolution === resolution)} disabled:cursor-not-allowed disabled:opacity-40`} onClick={() => onChange({ ...settings, resolution })}>{resolution.toUpperCase()}</button>)}</div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
        比例{ignoresSize ? <span className="text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">{options.ratios.map((ratio) => <RatioButton key={ratio} ratio={ratio} active={settings.ratio === ratio} disabled={ignoresSize} onClick={() => onChange({ ...settings, ratio })} />)}</div>
      <p className="mb-2 text-[11px] font-medium text-ink-muted">生成数量</p>
      <div className="mb-3 flex gap-1.5">{([1, 2, 3, 4] as const).map((count) => <button key={count} type="button" aria-pressed={settings.count === count} className={optionButtonClass(settings.count === count)} onClick={() => onChange({ ...settings, count })}>{count}张</button>)}</div>
      {/* 参考强度（图生图遵循度，即梦式 0~100）：默认不传（渠道默认），拖动即启用。 */}
      <p className="mb-2 text-[11px] font-medium text-ink-muted">参考强度（图生图）</p>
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
      <p className="mb-2 text-[11px] font-medium text-ink-muted">比例</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{VIDEO_RATIOS.map((ratio) => <RatioButton key={ratio} ratio={ratio} active={settings.ratio === ratio} onClick={() => onChange({ ...settings, ratio })} />)}</div>
      <p className="mb-2 text-[11px] font-medium text-ink-muted">清晰度</p>
      <div className="mb-3 flex gap-1.5">{VIDEO_QUALITIES.map((quality) => <button key={quality} type="button" aria-pressed={settings.quality === quality} className={optionButtonClass(settings.quality === quality)} onClick={() => onChange({ ...settings, quality })}>{quality.toUpperCase()}</button>)}</div>
      <p className="mb-2 text-[11px] font-medium text-ink-muted">视频时长</p>
      <div className="mb-3 flex items-center gap-3"><input type="range" min={1} max={10} step={1} value={settings.durationSeconds} onChange={(event) => onChange({ ...settings, durationSeconds: Number(event.target.value) })} className="flex-1 accent-accent-info" /><span className="w-7 text-right text-[11px] tabular-nums text-ink-soft">{settings.durationSeconds}s</span></div>
      <p className="mb-2 text-[11px] font-medium text-ink-muted">生成音频</p>
      <div className="mb-3 flex gap-1.5"><button type="button" aria-pressed={settings.generateAudio} className={optionButtonClass(settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: true })}>开启</button><button type="button" aria-pressed={!settings.generateAudio} className={optionButtonClass(!settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: false })}>关闭</button></div>
      <p className="mb-2 text-[11px] font-medium text-ink-muted">生成数量</p>
      <div className="mb-3 flex gap-1.5">{([1, 2, 3, 4] as const).map((count) => <button key={count} type="button" aria-pressed={settings.count === count} className={optionButtonClass(settings.count === count)} onClick={() => onChange({ ...settings, count })}>{count}个</button>)}</div>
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
      <p className="mb-2 text-[11px] font-medium text-ink-muted">高级设置</p>
      <label className="mb-2 flex cursor-pointer items-center justify-between gap-2 text-xs text-ink-soft">
        <span>自动校验素材</span>
        <input type="checkbox" className="size-3.5 accent-accent-info" checked={advanced.autoValidateAssets} onChange={(event) => onChange({ ...advanced, autoValidateAssets: event.target.checked })} />
      </label>
      <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-ink-soft">
        <span>智能引用 AutoLink</span>
        <input type="checkbox" className="size-3.5 accent-accent-info" checked={advanced.autoLinkReferences} onChange={(event) => onChange({ ...advanced, autoLinkReferences: event.target.checked })} />
      </label>
    </div>
  );
}
