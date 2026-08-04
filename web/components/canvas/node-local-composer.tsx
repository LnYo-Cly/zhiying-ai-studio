"use client";

import { Maximize2, Minimize2, Parentheses, Plus, Sparkles, X } from "lucide-react";
import { type CSSProperties, type ReactNode, useRef, useState, useEffect } from "react";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowNode, VideoGenerationType } from "@/lib/zhiying/workflow-model";
import { ComposerBottomBar } from "./node-local-composer-bottom-bar";
import {
  DEFAULT_IMAGE_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  getComposerPrompt,
  getTextPreview,
  type ImageSettings,
  type PromptTarget,
  type VideoSettings,
} from "./node-local-composer-types";

export type { PromptTarget } from "./node-local-composer-types";
export { isLocalComposerNode } from "./node-local-composer-types";

function QuickActionButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick?: () => void }) {
  return <button type="button" className="flex items-center gap-1.5 rounded-full bg-[#252629] px-2.5 py-[5px] text-[11px] font-medium text-[#c7cad1] transition hover:bg-[#35383e] hover:text-white" onClick={onClick}>{icon}<span>{label}</span></button>;
}

export function NodeLocalComposer({
  node, models, currentModel, onClose, onOpenTextEditor, onExpandTextEditor, onPromptCommit, onCreateOutput, onSwitchModel, style,
}: {
  node: WorkflowNode; models: ModelCatalogItem[]; currentModel: string; onClose: () => void; onOpenTextEditor: () => void; onExpandTextEditor?: () => void; onOpenDetails?: () => void;
  onPromptCommit: (prompt: string) => void; onCreateOutput: (target: PromptTarget, prompt: string) => void; onSwitchModel: (modelId: string) => void; style?: CSSProperties;
}) {
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const [showModel, setShowModel] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imageSettings, setImageSettings] = useState<ImageSettings>(DEFAULT_IMAGE_SETTINGS);
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);
  const [genType, setGenType] = useState<VideoGenerationType>("text-to-video");
  const [showGenType, setShowGenType] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setPrompt(getComposerPrompt(node)), [node.id]);

  const isText = node.kind === "text";
  const isImage = node.kind === "image";
  const isVideo = node.kind === "video";
  const isAudio = node.kind === "audio";
  const settingsLabel = isImage ? `${imageSettings.ratio} · ${imageSettings.resolution.toUpperCase()} · ${imageSettings.count}张` : isVideo ? `${videoSettings.ratio} · ${videoSettings.quality.toUpperCase()} · ${videoSettings.durationSeconds}s` : null;
  const commit = () => { if (!isText) onPromptCommit(prompt); };
  const handleSend = () => { commit(); if (isImage) onCreateOutput("image", prompt); else if (isVideo) onCreateOutput("video", prompt); else if (isAudio) onCreateOutput("audio", prompt); };
  const insertToken = (token: string) => { const textarea = textareaRef.current; if (!textarea) return; const start = textarea.selectionStart; setPrompt(`${prompt.slice(0, start)}${token}${prompt.slice(textarea.selectionEnd)}`); };
  const quickRow = <div className="flex items-center gap-1.5">{isImage ? <><QuickActionButton icon={<Plus className="size-3" />} label="参考" /><QuickActionButton icon={<Sparkles className="size-3" />} label="风格" /></> : null}{isVideo ? <><QuickActionButton icon={<Plus className="size-3" />} label="参考" /><QuickActionButton icon={<Sparkles className="size-3" />} label="标记" /><QuickActionButton icon={<Sparkles className="size-3" />} label="特效" /><QuickActionButton icon={<Sparkles className="size-3" />} label="运镜" /></> : null}{isAudio ? <><QuickActionButton icon={<span className="font-mono text-[9px] leading-none">&lt;#&gt;</span>} label="停顿" onClick={() => insertToken("<#>")} /><QuickActionButton icon={<Parentheses className="size-3" />} label="语气词" onClick={() => insertToken("()")} /></> : null}</div>;
  const bottomBar = <ComposerBottomBar isText={isText} isImage={isImage} isVideo={isVideo} isAudio={isAudio} prompt={prompt} models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} showModel={showModel} setShowModel={setShowModel} showSettings={showSettings} setShowSettings={setShowSettings} showGenType={showGenType} setShowGenType={setShowGenType} imageSettings={imageSettings} setImageSettings={setImageSettings} videoSettings={videoSettings} setVideoSettings={setVideoSettings} genType={genType} setGenType={setGenType} settingsLabel={settingsLabel} onSend={handleSend} />;

  if (expanded) return <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[rgba(10,10,10,0.95)] p-4" role="dialog" aria-modal="true" aria-label={`${node.title} 展开编辑`} onClick={(event) => { if (event.target === event.currentTarget) setExpanded(false); }}><div className="flex h-[582.5px] max-h-[90dvh] w-[800px] max-w-[90vw] flex-col overflow-hidden rounded-[16px] border border-[#363636] bg-[#262626] shadow-[0_4px_10px_rgba(0,0,0,0.12)]"><div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#2a2c30] px-6">{quickRow}<div className="min-w-0 flex-1" /><button type="button" className="grid size-7 place-items-center rounded-lg text-[#9ca0a8] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => setExpanded(false)} aria-label="收起"><Minimize2 className="size-4" /></button></div><div className="min-h-0 flex-1 px-6 pt-4">{isText ? <button type="button" className="block size-full rounded-xl bg-[#171717] px-4 py-3 text-left text-[14px] leading-[1.8] text-[#9ca0a8] hover:bg-[#1c1c1c]" onClick={() => { setExpanded(false); onOpenTextEditor(); }}>{getTextPreview(node) || "写下你想讲的故事、场景或角色设定…"}</button> : <textarea ref={textareaRef} value={prompt} autoFocus onChange={(event) => setPrompt(event.target.value)} onBlur={commit} onKeyDown={(event) => { event.stopPropagation(); if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); handleSend(); } }} placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"} className="size-full resize-none bg-transparent text-[14px] leading-[1.8] text-[#e0e1e4] outline-none placeholder:text-[#5f646d]" />}</div><div className="shrink-0 border-t border-[#2a2c30] px-6 py-2.5">{bottomBar}</div></div></div>;

  return <section className="flex w-[660px] min-w-[660px] max-w-[660px] flex-col overflow-hidden rounded-[16px] border border-[#363636] bg-[#262626] shadow-[0_4px_10px_rgba(0,0,0,0.12)]" data-node-local-composer data-node-id={node.id} style={style} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>{!isText ? <div className="flex items-center gap-1.5 px-2 pb-1 pt-2">{quickRow}<div className="min-w-0 flex-1" /><button type="button" className="grid size-7 shrink-0 place-items-center rounded-lg text-[#919191] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => setExpanded(true)} aria-label="展开"><Maximize2 className="size-3.5" /></button><button type="button" className="grid size-7 shrink-0 place-items-center rounded-lg text-[#919191] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={onClose} aria-label="关闭"><X className="size-3.5" /></button></div> : null}<div className={`relative ${isText ? "px-2 pt-2 pb-1" : "px-2 pb-1"}`}><div className="rounded-[12px]">{isText ? <button type="button" className="block min-h-[80px] w-full rounded-[12px] px-3 py-2 text-left text-[14px] leading-[1.8] text-[#525252] transition hover:text-[#9ca0a8]" onClick={onOpenTextEditor} aria-label={`${node.title} 提示词`}><span className="line-clamp-3">{getTextPreview(node) || "写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。"}</span></button> : <textarea ref={textareaRef} value={prompt} onChange={(event) => setPrompt(event.target.value)} onBlur={commit} onKeyDown={(event) => { event.stopPropagation(); if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); handleSend(); } }} placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"} className="block min-h-[80px] w-full resize-none bg-transparent px-3 py-2 text-[14px] leading-[1.8] text-[#f7f7f7] outline-none placeholder:text-[#525252]" aria-label={`${node.title} 提示词`} />}</div>{isText ? <button type="button" className="absolute right-2 top-2 grid size-7 shrink-0 place-items-center rounded-lg text-[#919191] transition hover:bg-[#2a2c30] hover:text-[#d9dadd]" onClick={() => onExpandTextEditor ? onExpandTextEditor() : setExpanded(true)} aria-label="展开"><Maximize2 className="size-3.5" /></button> : null}</div>{bottomBar}</section>;
}
