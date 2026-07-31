"use client";

import {
  ChevronDown,
  ChevronUp,
  Expand,
  Film,
  Hash,
  ImageIcon,
  Parentheses,
  Plus,
  Send,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  getTextContentPlainText,
  type WorkflowNode,
  type VideoGenerationType,
} from "@/lib/zhiying/workflow-model";

// ---------- Types ----------

export type PromptTarget = "image" | "video" | "audio";

export interface ComposerQuickRef {
  role: "first-frame" | "last-frame" | "reference";
  nodeId: string;
  label: string;
  thumbnailUrl?: string;
}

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

// ---------- Guard ----------
export function isLocalComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  return node?.kind === "text" || node?.kind === "image" || node?.kind === "video" || node?.kind === "audio";
}

function getPrompt(node: WorkflowNode) {
  if (node.content?.kind === "image" || node.content?.kind === "video") return (node.content as { prompt?: string }).prompt ?? "";
  if (node.content?.kind === "audio") return (node.content as { text?: string }).text ?? "";
  return "";
}

// ---------- Model selector popup ----------
function ModelSelectorPopup({
  models, currentModel, onSelect, onClose,
}: {
  models: ModelCatalogItem[];
  currentModel: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const keyHandler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", handler);
    window.addEventListener("keydown", keyHandler);
    return () => { window.removeEventListener("mousedown", handler); window.removeEventListener("keydown", keyHandler); };
  }, [onClose]);

  const enabled = models.filter((m) => m.enabled);
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 min-w-[220px] overflow-hidden rounded-xl border border-[#3a3d44] bg-[#1d1f22] shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
      {enabled.map((m) => (
        <button
          key={m.id} type="button"
          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-[#2a2c30] ${currentModel === m.id ? "bg-[#f1f1f2]/10" : ""}`}
          onClick={() => { onSelect(m.id); onClose(); }}
        >
          <Sparkles className="size-4 shrink-0 text-[#9ca0a8]" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-semibold text-[#d9dadd]">{m.displayName}</div>
            {m.creditCost != null && <div className="text-[10px] text-[#6b7079]">{m.creditCost} 积分/次</div>}
          </div>
          {m.estimatedSeconds != null && (
            <span className="shrink-0 text-[10px] text-[#6b7079]">{m.estimatedSeconds}s</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---------- Image settings popup ----------
function ImageSettingsPopup({ settings, onChange, onClose }: { settings: ImageSettings; onChange: (s: ImageSettings) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [onClose]);
  const btn = (active: boolean) => `rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition ${active ? "border-[#f1f1f2] bg-[#f1f1f2] text-[#17181a]" : "border-[#3a3d44] bg-[#2a2c30] text-[#d9dadd] hover:bg-[#35383e]"}`;
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-[280px] overflow-hidden rounded-xl border border-[#3a3d44] bg-[#1d1f22] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">分辨率</div>
      <div className="mb-3 flex gap-1.5">
        {(["1k","2k","4k"] as const).map((r) => <button key={r} type="button" className={btn(settings.resolution === r)} onClick={() => onChange({ ...settings, resolution: r })}>{r.toUpperCase()}</button>)}
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">比例</div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {IMAGE_RATIOS.map((r) => <button key={r} type="button" className={btn(settings.ratio === r)} onClick={() => onChange({ ...settings, ratio: r })}>{r}</button>)}
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">生成数量</div>
      <div className="flex gap-1.5">
        {([1,2,4] as const).map((n) => <button key={n} type="button" className={btn(settings.count === n)} onClick={() => onChange({ ...settings, count: n })}>{n}张</button>)}
      </div>
    </div>
  );
}

// ---------- Video settings popup ----------
function VideoSettingsPopup({ settings, onChange, onClose }: { settings: VideoSettings; onChange: (s: VideoSettings) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [onClose]);
  const btn = (active: boolean) => `rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition ${active ? "border-[#f1f1f2] bg-[#f1f1f2] text-[#17181a]" : "border-[#3a3d44] bg-[#2a2c30] text-[#d9dadd] hover:bg-[#35383e]"}`;
  return (
    <div ref={ref} className="absolute bottom-full left-0 z-50 mb-2 w-[320px] overflow-hidden rounded-xl border border-[#3a3d44] bg-[#1d1f22] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">比例</div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {VIDEO_RATIOS.map((r) => <button key={r} type="button" className={btn(settings.ratio === r)} onClick={() => onChange({ ...settings, ratio: r })}>{r}</button>)}
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">清晰度</div>
      <div className="mb-3 flex gap-1.5">
        {VIDEO_QUALITIES.map((q) => <button key={q} type="button" className={btn(settings.quality === q)} onClick={() => onChange({ ...settings, quality: q })}>{q.toUpperCase()}</button>)}
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">视频时长</div>
      <div className="mb-3 flex items-center gap-3">
        <input type="range" min={1} max={10} step={1} value={settings.durationSeconds} onChange={(e) => onChange({ ...settings, durationSeconds: Number(e.target.value) })} className="flex-1 accent-sky-400" />
        <span className="w-8 text-right text-[11px] text-[#d9dadd]">{settings.durationSeconds}s</span>
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">生成音频</div>
      <div className="mb-3 flex gap-1.5">
        <button type="button" className={btn(settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: true })}>开启</button>
        <button type="button" className={btn(!settings.generateAudio)} onClick={() => onChange({ ...settings, generateAudio: false })}>关闭</button>
      </div>
      <div className="mb-2 text-[11px] font-semibold text-[#9ca0a8]">生成数量</div>
      <div className="flex gap-1.5">
        {([1,2,4] as const).map((n) => <button key={n} type="button" className={btn(settings.count === n)} onClick={() => onChange({ ...settings, count: n })}>{n}个</button>)}
      </div>
    </div>
  );
}

// ---------- QuickBtn helper ----------
function QuickBtn({ icon, label, onClick }: { icon: ReactNode; label: string; onClick?: () => void }) {
  return (
    <button type="button" className="flex items-center gap-1 rounded-md border border-[#3a3d44] px-1.5 py-0.5 text-[10px] font-semibold text-[#9ca0a8] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={onClick}>
      {icon}<span>{label}</span>
    </button>
  );
}

// ---------- Main NodeLocalComposer ----------
export function NodeLocalComposer({
  node, models, currentModel, onClose, onOpenTextEditor, onOpenDetails,
  onPromptCommit, onCreateOutput, onSwitchModel, style,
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

  const isText = node.kind === "text";
  const isImage = node.kind === "image";
  const isVideo = node.kind === "video";
  const isAudio = node.kind === "audio";
  const currentModelItem = models.find((m) => m.id === currentModel);
  const settingsLabel = isImage
    ? `${imgSettings.ratio} · ${imgSettings.resolution.toUpperCase()} · ${imgSettings.count}张`
    : isVideo ? `${vidSettings.ratio} · ${vidSettings.quality.toUpperCase()} · ${vidSettings.durationSeconds}s` : null;

  function commit() { if (!isText) onPromptCommit(prompt); }
  function handleSend() {
    commit();
    if (isImage) onCreateOutput("image", prompt);
    else if (isVideo) onCreateOutput("video", prompt);
    else if (isAudio) onCreateOutput("audio", prompt);
  }

  const inner = (
    <section
      className="w-[min(380px,calc(100vw-32px))] rounded-xl border border-[#3a3d44] bg-[#18191b]/98 shadow-[0_16px_42px_rgba(0,0,0,0.50)] backdrop-blur-xl"
      data-node-local-composer data-node-id={node.id}
      style={expanded ? undefined : style}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Quick action row */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#2a2c30] px-2.5 py-1.5">
        {isImage && (<><QuickBtn icon={<Plus className="size-3" />} label="参考" /><QuickBtn icon={<Sparkles className="size-3" />} label="风格" /></>)}
        {isVideo && (<><QuickBtn icon={<Plus className="size-3" />} label="参考" /><QuickBtn icon={<Hash className="size-3" />} label="标记" /><QuickBtn icon={<ImageIcon className="size-3" />} label="特效" /><QuickBtn icon={<Film className="size-3" />} label="运镜" /></>)}
        {isAudio && (
          <>
            <QuickBtn icon={<span className="font-mono text-[9px]">&lt;#&gt;</span>} label="停顿" onClick={() => { const ta = textareaRef.current; if (!ta) return; const s = ta.selectionStart; setPrompt(prompt.slice(0, s) + "<#>" + prompt.slice(ta.selectionEnd)); }} />
            <QuickBtn icon={<Parentheses className="size-3" />} label="语气词" onClick={() => { const ta = textareaRef.current; if (!ta) return; const s = ta.selectionStart; setPrompt(prompt.slice(0, s) + "()" + prompt.slice(ta.selectionEnd)); }} />
          </>
        )}
        <div className="flex-1" />
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#6b7079] hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => setExpanded(true)} aria-label="展开"><Expand className="size-3.5" /></button>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#6b7079] hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={onClose} aria-label="关闭"><X className="size-3.5" /></button>
      </div>
      {/* Input */}
      <div className="p-2.5">
        {isText ? (
          <button type="button" className="block w-full rounded-lg border border-[#303237] bg-[#202225] px-3 py-2.5 text-left text-[12px] leading-5 text-[#c7cad1] hover:border-[#565b64]" onClick={onOpenTextEditor}>
            <span className="line-clamp-3">{getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined) || "写下你想讲的故事、场景或角色设定…"}</span>
          </button>
        ) : (
          <textarea ref={textareaRef} value={prompt} onChange={(e) => setPrompt(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); handleSend(); } }}
            placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"}
            className="min-h-[72px] w-full resize-none rounded-lg border border-[#303237] bg-[#202225] px-3 py-2.5 text-[12px] leading-5 text-[#e0e1e4] outline-none placeholder:text-[#5f646d] focus:border-[#565b64]"
          />
        )}
      </div>
      {/* Bottom toolbar */}
      <div className="relative flex flex-wrap items-center gap-1.5 border-t border-[#2a2c30] px-2.5 py-1.5">
        <div className="relative">
          <button type="button" className="flex items-center gap-1 rounded-md border border-[#3a3d44] px-2 py-1 text-[11px] text-[#d9dadd] hover:bg-[#2a2c30]" onClick={() => setShowModel((v) => !v)}>
            <Sparkles className="size-3 text-[#9ca0a8]" /><span className="max-w-[80px] truncate">{currentModelItem?.displayName ?? currentModel}</span>
            {showModel ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </button>
          {showModel && <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={onSwitchModel} onClose={() => setShowModel(false)} />}
        </div>
        {isVideo && (
          <div className="relative">
            <button type="button" className="flex items-center gap-1 rounded-md border border-[#3a3d44] px-2 py-1 text-[11px] text-[#d9dadd] hover:bg-[#2a2c30]" onClick={() => setShowGenType((v) => !v)}>
              <span>{GEN_TYPES.find((t) => t.value === genType)?.label ?? "文生视频"}</span>
              {showGenType ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
            {showGenType && (
              <div className="absolute bottom-full left-0 z-50 mb-1.5 overflow-hidden rounded-lg border border-[#3a3d44] bg-[#1d1f22] shadow-xl">
                {GEN_TYPES.map((t) => <button key={t.value} type="button" className={`block w-full whitespace-nowrap px-3 py-2 text-left text-[11px] hover:bg-[#2a2c30] ${genType === t.value ? "text-sky-400" : "text-[#d9dadd]"}`} onClick={() => { setGenType(t.value); setShowGenType(false); }}>{t.label}</button>)}
              </div>
            )}
          </div>
        )}
        {settingsLabel && (
          <div className="relative">
            <button type="button" className="flex items-center gap-1 rounded-md border border-[#3a3d44] px-2 py-1 text-[11px] text-[#d9dadd] hover:bg-[#2a2c30]" onClick={() => setShowSettings((v) => !v)}>
              <SlidersHorizontal className="size-3 text-[#9ca0a8]" /><span className="max-w-[120px] truncate">{settingsLabel}</span>
              {showSettings ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
            {showSettings && isImage && <ImageSettingsPopup settings={imgSettings} onChange={setImgSettings} onClose={() => setShowSettings(false)} />}
            {showSettings && isVideo && <VideoSettingsPopup settings={vidSettings} onChange={setVidSettings} onClose={() => setShowSettings(false)} />}
          </div>
        )}
        {isAudio && <span className="text-[10px] text-[#5f646d]">{prompt.length}/50000</span>}
        <div className="flex-1" />
        {isText
          ? <button type="button" className="flex h-7 items-center gap-1.5 rounded-md border border-[#3a3d44] px-2.5 text-[11px] font-semibold text-[#c7cad1] hover:bg-[#2a2c30]" onClick={onOpenDetails}><SlidersHorizontal className="size-3.5" /> 详细</button>
          : <button type="button" className="grid size-8 place-items-center rounded-lg bg-[#f1f1f2] text-[#18191b] hover:bg-white" onClick={handleSend} aria-label="生成"><Zap className="size-4" /></button>
        }
      </div>
    </section>
  );

  if (expanded) {
    return (
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setExpanded(false)}>
        <div className="w-[min(640px,calc(100vw-48px))]" onClick={(e) => e.stopPropagation()}>{inner}</div>
      </div>
    );
  }
  return inner;
}
