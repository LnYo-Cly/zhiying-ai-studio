"use client";

import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Film,
  Hash,
  ImageIcon,
  Maximize2,
  Minimize2,
  Parentheses,
  Plus,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  getTextContentPlainText,
  type WorkflowNode,
  type VideoGenerationType,
} from "@/lib/zhiying/workflow-model";

// ─── Types ────────────────────────────────────────────────────────────────────
export type PromptTarget = "image" | "video" | "audio";

interface ImageSettings { ratio: string; resolution: "1k" | "2k" | "4k"; count: 1 | 2 | 4 }
interface VideoSettings { ratio: string; quality: "480p" | "720p" | "1080p" | "4k"; durationSeconds: number; generateAudio: boolean; count: 1 | 2 | 4 }

const DEFAULT_IMAGE_SETTINGS: ImageSettings = { ratio: "16:9", resolution: "1k", count: 1 };
const DEFAULT_VIDEO_SETTINGS: VideoSettings = { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 };
const IMAGE_RATIOS = ["1:1", "9:16", "16:9", "3:4", "4:3"] as const;
const VIDEO_RATIOS = ["Auto", "16:9", "4:3", "1:1", "3:4", "9:16", "21:9"] as const;
const VIDEO_QUALITIES = ["480p", "720p", "1080p", "4k"] as const;
const GEN_TYPES: { value: VideoGenerationType; label: string }[] = [
  { value: "text-to-video", label: "文生视频" },
  { value: "first-frame",   label: "首帧" },
  { value: "last-frame",    label: "尾帧" },
  { value: "first-last-frame", label: "首尾帧" },
  { value: "image-to-video", label: "图生视频" },
];

// ─── Guard ────────────────────────────────────────────────────────────────────
export function isLocalComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  return node?.kind === "text" || node?.kind === "image" || node?.kind === "video" || node?.kind === "audio";
}

function getPrompt(node: WorkflowNode) {
  if (node.content?.kind === "image" || node.content?.kind === "video")
    return (node.content as { prompt?: string }).prompt ?? "";
  if (node.content?.kind === "audio")
    return (node.content as { text?: string }).text ?? "";
  return "";
}

// ─── Shared selector button style ─────────────────────────────────────────────
const selBtnCls = "flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#9ca0a8] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]";

// ─── Model selector popup ─────────────────────────────────────────────────────
function ModelSelectorPopup({ models, currentModel, onSelect, onClose }: {
  models: ModelCatalogItem[]; currentModel: string;
  onSelect: (id: string) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", h); window.addEventListener("keydown", k);
    return () => { window.removeEventListener("mousedown", h); window.removeEventListener("keydown", k); };
  }, [onClose]);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 min-w-[200px] overflow-hidden rounded-xl border border-[#2a2c30] bg-[#18191b] shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      {models.filter((m) => m.enabled).map((m) => (
        <button key={m.id} type="button"
          className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[12px] transition hover:bg-[#2a2c30] ${currentModel === m.id ? "text-white" : "text-[#9ca0a8]"}`}
          onClick={() => { onSelect(m.id); onClose(); }}>
          <Sparkles className="size-3.5 shrink-0 text-[#6b7079]" />
          <span className="flex-1 truncate">{m.displayName}</span>
          {m.estimatedSeconds != null && <span className="shrink-0 text-[10px] text-[#5f646d]">{m.estimatedSeconds}s</span>}
        </button>
      ))}
    </div>
  );
}

// ─── Settings popups ──────────────────────────────────────────────────────────
const optBtnCls = (active: boolean) =>
  `rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition ${
    active ? "border-[#f1f1f2] bg-[#f1f1f2] text-[#17181a]" : "border-[#2a2c30] bg-[#2a2c30] text-[#d9dadd] hover:bg-[#35383e]"
  }`;

function ImageSettingsPopup({ settings, onChange, onClose }: {
  settings: ImageSettings; onChange: (s: ImageSettings) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", h); return () => window.removeEventListener("mousedown", h);
  }, [onClose]);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-72 overflow-hidden rounded-xl border border-[#2a2c30] bg-[#18191b] p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">分辨率</p>
      <div className="mb-3 flex gap-1.5">{(["1k","2k","4k"] as const).map((r) => <button key={r} type="button" className={optBtnCls(settings.resolution === r)} onClick={() => onChange({...settings,resolution:r})}>{r.toUpperCase()}</button>)}</div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">比例</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{IMAGE_RATIOS.map((r) => <button key={r} type="button" className={optBtnCls(settings.ratio === r)} onClick={() => onChange({...settings,ratio:r})}>{r}</button>)}</div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">生成数量</p>
      <div className="flex gap-1.5">{([1,2,4] as const).map((n) => <button key={n} type="button" className={optBtnCls(settings.count === n)} onClick={() => onChange({...settings,count:n})}>{n}张</button>)}</div>
    </div>
  );
}

function VideoSettingsPopup({ settings, onChange, onClose }: {
  settings: VideoSettings; onChange: (s: VideoSettings) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", h); return () => window.removeEventListener("mousedown", h);
  }, [onClose]);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-80 overflow-hidden rounded-xl border border-[#2a2c30] bg-[#18191b] p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.6)]">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">比例</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{VIDEO_RATIOS.map((r) => <button key={r} type="button" className={optBtnCls(settings.ratio === r)} onClick={() => onChange({...settings,ratio:r})}>{r}</button>)}</div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">清晰度</p>
      <div className="mb-3 flex gap-1.5">{VIDEO_QUALITIES.map((q) => <button key={q} type="button" className={optBtnCls(settings.quality === q)} onClick={() => onChange({...settings,quality:q})}>{q.toUpperCase()}</button>)}</div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">视频时长</p>
      <div className="mb-3 flex items-center gap-3">
        <input type="range" min={1} max={10} step={1} value={settings.durationSeconds} onChange={(e) => onChange({...settings,durationSeconds:Number(e.target.value)})} className="flex-1 accent-sky-400" />
        <span className="w-7 text-right text-[11px] text-[#d9dadd]">{settings.durationSeconds}s</span>
      </div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">生成音频</p>
      <div className="mb-3 flex gap-1.5">
        <button type="button" className={optBtnCls(settings.generateAudio)} onClick={() => onChange({...settings,generateAudio:true})}>开启</button>
        <button type="button" className={optBtnCls(!settings.generateAudio)} onClick={() => onChange({...settings,generateAudio:false})}>关闭</button>
      </div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f646d]">生成数量</p>
      <div className="flex gap-1.5">{([1,2,4] as const).map((n) => <button key={n} type="button" className={optBtnCls(settings.count === n)} onClick={() => onChange({...settings,count:n})}>{n}个</button>)}</div>
    </div>
  );
}

// ─── Pill quick-action button ─────────────────────────────────────────────────
function QBtn({ icon, label, onClick }: { icon: ReactNode; label: string; onClick?: () => void }) {
  return (
    <button type="button"
      className="flex items-center gap-1.5 rounded-full bg-[#252629] px-2.5 py-[5px] text-[11px] font-medium text-[#c7cad1] transition hover:bg-[#35383e] hover:text-white"
      onClick={onClick}>
      {icon}<span>{label}</span>
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function NodeLocalComposer({
  node, models, currentModel,
  onClose, onOpenTextEditor, onOpenDetails,
  onPromptCommit, onCreateOutput, onSwitchModel,
  style,
}: {
  node: WorkflowNode;
  models: ModelCatalogItem[];
  currentModel: string;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onOpenDetails: () => void;
  onPromptCommit: (prompt: string) => void;
  onCreateOutput: (target: PromptTarget, prompt: string) => void;
  onSwitchModel: (modelId: string) => void;
  style?: CSSProperties;
}) {
  const [prompt, setPrompt] = useState(() => getPrompt(node));
  const [showModel, setShowModel] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imgSettings, setImgSettings] = useState<ImageSettings>(DEFAULT_IMAGE_SETTINGS);
  const [vidSettings, setVidSettings] = useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);
  const [genType, setGenType] = useState<VideoGenerationType>("text-to-video");
  const [showGenType, setShowGenType] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setPrompt(getPrompt(node)); }, [node.id]);

  const isText  = node.kind === "text";
  const isImage = node.kind === "image";
  const isVideo = node.kind === "video";
  const isAudio = node.kind === "audio";
  const currentModelItem = models.find((m) => m.id === currentModel);

  // Settings compact label — intentionally short to fit one line
  const settingsLabel = isImage
    ? `${imgSettings.ratio} · ${imgSettings.resolution.toUpperCase()} · ${imgSettings.count}张`
    : isVideo
      ? `${vidSettings.ratio} · ${vidSettings.quality.toUpperCase()} · ${vidSettings.durationSeconds}s`
      : null;

  function commit() { if (!isText) onPromptCommit(prompt); }
  function handleSend() {
    commit();
    if (isImage) onCreateOutput("image", prompt);
    else if (isVideo) onCreateOutput("video", prompt);
    else if (isAudio) onCreateOutput("audio", prompt);
  }

  // ── Quick action row (shared between normal + expanded) ──
  const quickRow = (
    <div className="flex items-center gap-1.5">
      {isImage && (<><QBtn icon={<Plus className="size-3" />} label="参考" /><QBtn icon={<Sparkles className="size-3" />} label="风格" /></>)}
      {isVideo && (<><QBtn icon={<Plus className="size-3" />} label="参考" /><QBtn icon={<Hash className="size-3" />} label="标记" /><QBtn icon={<ImageIcon className="size-3" />} label="特效" /><QBtn icon={<Film className="size-3" />} label="运镜" /></>)}
      {isAudio && (
        <>
          <QBtn icon={<span className="font-mono text-[9px] leading-none">&lt;#&gt;</span>} label="停顿"
            onClick={() => { const ta = textareaRef.current; if (!ta) return; const s = ta.selectionStart; setPrompt(prompt.slice(0, s) + "<#>" + prompt.slice(ta.selectionEnd)); }} />
          <QBtn icon={<Parentheses className="size-3" />} label="语气词"
            onClick={() => { const ta = textareaRef.current; if (!ta) return; const s = ta.selectionStart; setPrompt(prompt.slice(0, s) + "()" + prompt.slice(ta.selectionEnd)); }} />
        </>
      )}
    </div>
  );

  // ── Bottom toolbar (shared between normal + expanded) ──
  const bottomBar = (
    <div className="relative flex items-center gap-1 border-t border-[#252629] px-3 py-2.5">
      {/* Model selector */}
      <div className="relative shrink-0">
        <button type="button" className={selBtnCls} onClick={() => setShowModel((v) => !v)}>
          <Sparkles className="size-3.5 shrink-0" />
          <span className="max-w-[72px] truncate">{currentModelItem?.displayName ?? currentModel}</span>
          {showModel ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
        </button>
        {showModel && <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} onClose={() => setShowModel(false)} />}
      </div>

      {/* Separator */}
      {(isVideo || settingsLabel) && <span className="h-3.5 w-px shrink-0 bg-[#2a2c30]" />}

      {/* Gen type (video only) */}
      {isVideo && (
        <div className="relative shrink-0">
          <button type="button" className={selBtnCls} onClick={() => setShowGenType((v) => !v)}>
            <span className="max-w-[56px] truncate">{GEN_TYPES.find((t) => t.value === genType)?.label ?? "文生视频"}</span>
            {showGenType ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
          </button>
          {showGenType && (
            <div className="absolute bottom-full left-0 z-50 mb-2 overflow-hidden rounded-xl border border-[#2a2c30] bg-[#18191b] shadow-xl">
              {GEN_TYPES.map((t) => (
                <button key={t.value} type="button" className={`block w-full whitespace-nowrap px-3.5 py-2 text-left text-[12px] transition hover:bg-[#2a2c30] ${genType === t.value ? "text-sky-400" : "text-[#9ca0a8]"}`}
                  onClick={() => { setGenType(t.value); setShowGenType(false); }}>{t.label}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Settings (image/video) */}
      {settingsLabel && (
        <div className="relative shrink-0">
          <button type="button" className={selBtnCls} onClick={() => setShowSettings((v) => !v)}>
            <SlidersHorizontal className="size-3.5 shrink-0" />
            <span className="max-w-[110px] truncate">{settingsLabel}</span>
            {showSettings ? <ChevronUp className="size-3 shrink-0" /> : <ChevronDown className="size-3 shrink-0" />}
          </button>
          {showSettings && isImage && <ImageSettingsPopup settings={imgSettings} onChange={setImgSettings} onClose={() => setShowSettings(false)} />}
          {showSettings && isVideo && <VideoSettingsPopup settings={vidSettings} onChange={setVidSettings} onClose={() => setShowSettings(false)} />}
        </div>
      )}

      {/* Audio char counter */}
      {isAudio && <span className="shrink-0 text-[10px] text-[#5f646d]">{prompt.length}/50000</span>}

      <div className="min-w-0 flex-1" />

      {/* Send / details */}
      {isText
        ? <button type="button" className="shrink-0 text-[11px] text-[#5f646d] transition hover:text-[#9ca0a8]" onClick={onOpenDetails}>详细编辑</button>
        : <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-[#18191b] shadow-sm transition hover:bg-zinc-100 active:scale-95" onClick={handleSend} aria-label="生成">
            <ArrowUp className="size-4" />
          </button>
      }
    </div>
  );

  // ── Expanded (full-screen) layout — LibTV style ──
  if (expanded) {
    return (
      <div className="fixed inset-0 z-[95] flex flex-col bg-[#18191b]">
        {/* Top bar */}
        <div className="flex items-center gap-2 border-b border-[#252629] px-5 py-3">
          {quickRow}
          <div className="min-w-0 flex-1" />
          <button type="button" className="grid size-8 place-items-center rounded-lg text-[#5f646d] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => setExpanded(false)} aria-label="收起">
            <Minimize2 className="size-4" />
          </button>
        </div>
        {/* Large textarea */}
        <div className="min-h-0 flex-1 px-5 pt-4">
          {isText ? (
            <button type="button" className="block w-full rounded-xl bg-[#202225] px-4 py-3 text-left text-[14px] leading-6 text-[#9ca0a8] hover:bg-[#252629]" onClick={() => { setExpanded(false); onOpenTextEditor(); }}>
              {getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined) || "写下你想讲的故事、场景或角色设定…"}
            </button>
          ) : (
            <textarea
              ref={textareaRef}
              value={prompt}
              autoFocus
              onChange={(e) => setPrompt(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); handleSend(); } }}
              placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"}
              className="size-full resize-none bg-transparent text-[14px] leading-6 text-[#e0e1e4] outline-none placeholder:text-[#5f646d]"
            />
          )}
        </div>
        {/* Bottom toolbar */}
        {bottomBar}
      </div>
    );
  }

  // ── Normal (floating card) layout ──
  return (
    <section
      className="w-[min(400px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-[#2a2c30] bg-[#18191b] shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
      data-node-local-composer
      data-node-id={node.id}
      style={style}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top bar: quick actions + expand + close */}
      <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-2">
        {quickRow}
        <div className="min-w-0 flex-1" />
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#5f646d] transition hover:bg-[#252629] hover:text-[#9ca0a8]" onClick={() => setExpanded(true)} aria-label="展开">
          <Maximize2 className="size-3.5" />
        </button>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#5f646d] transition hover:bg-[#252629] hover:text-[#9ca0a8]" onClick={onClose} aria-label="关闭">
          <X className="size-3.5" />
        </button>
      </div>

      {/* Input area — no border, transparent bg */}
      <div className="px-3 pb-1">
        {isText ? (
          <button type="button"
            className="block w-full rounded-lg px-1 py-1 text-left text-[13px] leading-5 text-[#9ca0a8] hover:text-[#d9dadd]"
            onClick={onOpenTextEditor}>
            <span className="line-clamp-3">
              {getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined) || "写下你想讲的故事、场景或角色设定…"}
            </span>
          </button>
        ) : (
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); handleSend(); } }}
            placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"}
            className="min-h-[80px] w-full resize-none bg-transparent text-[13px] leading-5 text-[#e0e1e4] outline-none placeholder:text-[#5f646d]"
            aria-label={`${node.title} 提示词`}
          />
        )}
      </div>

      {/* Bottom toolbar */}
      {bottomBar}
    </section>
  );
}
