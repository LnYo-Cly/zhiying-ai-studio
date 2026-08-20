"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useRef } from "react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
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
      ? "border-[#f1f1f2] bg-[#f1f1f2] text-[#17181a]"
      : "border-line-soft bg-surface-hover text-ink-soft hover:bg-[#35383e]"
  }`;

export function ModelSelectorPopup({ models, currentModel, onSelect, onClose }: {
  models: ModelCatalogItem[];
  currentModel: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 min-w-[200px] overflow-hidden rounded-xl border border-line-soft bg-surface-panel shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      {models.filter((model) => model.enabled).map((model) => (
        <button key={model.id} type="button" className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[12px] transition hover:bg-surface-hover ${currentModel === model.id ? "text-white" : "text-ink-muted"}`} onClick={() => { onSelect(model.id); onClose(); }}>
          <Sparkles className="size-3.5 shrink-0 text-ink-floor" />
          <span className="flex-1 truncate">{model.displayName}</span>
          {typeof model.metadata?.estimatedSeconds === "number" ? <span className="shrink-0 text-[10px] text-ink-floor">{model.metadata.estimatedSeconds}s</span> : null}
        </button>
      ))}
    </div>
  );
}

export function ImageSettingsPopup({ settings, onChange, advanced, onAdvancedChange, ignoresSize = false, onClose }: {
  settings: ImageSettings;
  onChange: (settings: ImageSettings) => void;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
  /** 该模型忽略分辨率/比例时禁用对应控件，避免假开关。 */
  ignoresSize?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener("mousedown", handleMouseDown);
    return () => window.removeEventListener("mousedown", handleMouseDown);
  }, [onClose]);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-72 overflow-hidden rounded-xl border border-line-soft bg-surface-panel p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      {/* 该模型忽略分辨率/比例（真机实测），因此禁用并说明，不做假开关。 */}
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">
        分辨率{ignoresSize ? <span className="normal-case tracking-normal text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex gap-1.5">{(["1k", "2k", "4k"] as const).map((resolution) => <button key={resolution} type="button" disabled={ignoresSize} className={`${optionButtonClass(settings.resolution === resolution)} disabled:cursor-not-allowed disabled:opacity-40`} onClick={() => onChange({ ...settings, resolution })}>{resolution.toUpperCase()}</button>)}</div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">
        比例{ignoresSize ? <span className="normal-case tracking-normal text-ink-floor">当前模型不支持</span> : null}
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">{IMAGE_RATIOS.map((ratio) => <button key={ratio} type="button" disabled={ignoresSize} className={`${optionButtonClass(settings.ratio === ratio)} disabled:cursor-not-allowed disabled:opacity-40`} onClick={() => onChange({ ...settings, ratio })}>{ratio}</button>)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">生成数量</p>
      <div className="mb-3 flex gap-1.5">{([1, 2, 4] as const).map((count) => <button key={count} type="button" className={optionButtonClass(settings.count === count)} onClick={() => onChange({ ...settings, count })}>{count}张</button>)}</div>
      {advanced && onAdvancedChange ? <AdvancedSettingsBlock advanced={advanced} onChange={onAdvancedChange} /> : null}
    </div>
  );
}

export function VideoSettingsPopup({ settings, onChange, advanced, onAdvancedChange, onClose }: {
  settings: VideoSettings;
  onChange: (settings: VideoSettings) => void;
  advanced?: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  onAdvancedChange?: (next: { autoValidateAssets: boolean; autoLinkReferences: boolean }) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener("mousedown", handleMouseDown);
    return () => window.removeEventListener("mousedown", handleMouseDown);
  }, [onClose]);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-80 overflow-hidden rounded-xl border border-line-soft bg-surface-panel p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">比例</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{VIDEO_RATIOS.map((ratio) => <button key={ratio} type="button" className={optionButtonClass(settings.ratio === ratio)} onClick={() => onChange({ ...settings, ratio })}>{ratio}</button>)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">清晰度</p>
      <div className="mb-3 flex gap-1.5">{VIDEO_QUALITIES.map((quality) => <button key={quality} type="button" className={optionButtonClass(settings.quality === quality)} onClick={() => onChange({ ...settings, quality })}>{quality.toUpperCase()}</button>)}</div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-floor">视频时长</p>
      <div className="mb-3 flex items-center gap-3"><input type="range" min={1} max={10} step={1} value={settings.durationSeconds} onChange={(event) => onChange({ ...settings, durationSeconds: Number(event.target.value) })} className="flex-1 accent-sky-400" /><span className="w-7 text-right text-[11px] text-ink-soft">{settings.durationSeconds}s</span></div>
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
        <input type="checkbox" className="size-3.5 accent-sky-400" checked={advanced.autoValidateAssets} onChange={(event) => onChange({ ...advanced, autoValidateAssets: event.target.checked })} />
      </label>
      <label className="flex cursor-pointer items-center justify-between gap-2 text-[12px] text-ink-soft">
        <span>智能引用 AutoLink</span>
        <input type="checkbox" className="size-3.5 accent-sky-400" checked={advanced.autoLinkReferences} onChange={(event) => onChange({ ...advanced, autoLinkReferences: event.target.checked })} />
      </label>
    </div>
  );
}
