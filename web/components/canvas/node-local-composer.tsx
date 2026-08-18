"use client";

import { Maximize2, Minimize2, X } from "lucide-react";
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { ModelCatalogItem, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { extractRichTextPlainText, type RichTextDocument, type WorkflowNode, type VideoGenerationType, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { ComposerBottomBar } from "./node-local-composer-bottom-bar";
import { ComposerReferenceCards, type ComposerMark, type ComposerReferenceCard } from "./composer-reference-cards";
import type { AssetPickItem } from "./composer-asset-picker";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { ComposerTextInput } from "./composer-text-input";
import { ComposerIconButton, ComposerSurface } from "./composer-shell";
import { useComposerGeneration } from "./use-composer-generation";
import { remapComposerReferenceSlots } from "./composer-reference-utils";
import {
  DEFAULT_IMAGE_SETTINGS, DEFAULT_VIDEO_SETTINGS, getAvailableGenerationTypes, getComposerModels,
  getComposerPrompt, type ImageSettings, type PromptTarget, type VideoSettings,
} from "./node-local-composer-types";
import { CreativeCatalogModal } from "./creative-catalog-modal";
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import { reportCreativeCatalogUsage } from "@/lib/zhiying/creative-catalog-api";
import { ComposerQuickPills } from "./composer-quick-pills";

export type { PromptTarget } from "./node-local-composer-types";
export { isLocalComposerNode } from "./node-local-composer-types";

function modalityFor(node: WorkflowNode) {
  return node.kind === "image" || node.kind === "video" || node.kind === "audio" ? node.kind : "text" as const;
}

type ExpandedResizeEdge = "top" | "right" | "bottom" | "left" | "top-right" | "bottom-right" | "bottom-left" | "top-left";
type ExpandedResizeDraft = { edge: ExpandedResizeEdge; startX: number; startY: number; width: number; height: number };

const EXPANDED_DEFAULT_SIZE = { width: 800, height: 582.5 };

function resizeDelta(edge: ExpandedResizeEdge, dx: number, dy: number) {
  const left = edge.includes("left");
  const right = edge.includes("right");
  const top = edge.includes("top");
  const bottom = edge.includes("bottom");
  return {
    width: right ? dx : left ? -dx : 0,
    height: bottom ? dy : top ? -dy : 0,
  };
}

export function NodeLocalComposer({
  node, projectId, models, currentModel, references = [], pickableNodes = [], assetLibrary,
  onRemoveReference, onAddReferenceFromNode, onReferencePickModeChange, onClose,
  onPromptCommit, onSwitchModel, onSubmissionChange, style,
}: {
  node: WorkflowNode;
  projectId?: string;
  models: ModelCatalogItem[];
  currentModel: string;
  references?: ComposerReferenceCard[];
  pickableNodes?: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  onRemoveReference?: (edgeId: string) => void;
  onAddReferenceFromNode?: (sourceNodeId: WorkflowNodeId) => void;
  onReferencePickModeChange?: (active: boolean) => void;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onExpandTextEditor?: () => void;
  /** @deprecated Media submission now stays on the current node via Composer v1. */
  onCreateOutput?: (target: PromptTarget, prompt: string) => void;
  onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void;
  onSubmissionChange?: (submission: ComposerSubmission, prompt: string) => void;
  style?: CSSProperties;
}) {
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const [showModel, setShowModel] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imageSettings, setImageSettings] = useState<ImageSettings>(DEFAULT_IMAGE_SETTINGS);
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);
  const [genType, setGenType] = useState<VideoGenerationType>("text-to-video");
  const [showGenType, setShowGenType] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [expandedSize, setExpandedSize] = useState(EXPANDED_DEFAULT_SIZE);
  const [remoteModels, setRemoteModels] = useState<ModelCatalogItem[] | null>(null);
  const [referenceOn, setReferenceOn] = useState(false);
  const [markOn, setMarkOn] = useState(false);
  const [advanced, setAdvanced] = useState({ autoValidateAssets: true, autoLinkReferences: true });
  const [catalogOpen, setCatalogOpen] = useState<CreativeCatalogKind | null>(null);
  const [selectedEffect, setSelectedEffect] = useState<CreativeCatalogItem | null>(null);
  const [selectedCamera, setSelectedCamera] = useState<CreativeCatalogItem | null>(null);
  const [selectedStyle, setSelectedStyle] = useState<CreativeCatalogItem | null>(null);
  const [marks, setMarks] = useState<ComposerMark[]>([]);
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const expandedResizeRef = useRef<ExpandedResizeDraft | null>(null);
  const isText = node.kind === "text";
  const isImage = node.kind === "image";
  const isVideo = node.kind === "video";
  const isAudio = node.kind === "audio";
  const modality = modalityFor(node);
  const composerModels = useMemo(() => getComposerModels(remoteModels ?? models, node.kind), [models, node.kind, remoteModels]);
  const effectiveModel = composerModels.some((model) => model.id === currentModel) ? currentModel : composerModels[0]?.id;
  const currentModelItem = composerModels.find((model) => model.id === effectiveModel);
  const generationTypes = useMemo(() => getAvailableGenerationTypes(composerModels, effectiveModel ?? currentModel), [composerModels, currentModel, effectiveModel]);
  const settingsLabel = isImage ? `${imageSettings.ratio} · ${imageSettings.resolution.toUpperCase()} · ${imageSettings.count}张` : isVideo ? `${videoSettings.ratio} · ${videoSettings.quality.toUpperCase()} · ${videoSettings.durationSeconds}s` : null;
  const composerReferences = useMemo(() => remapComposerReferenceSlots(references, modality, genType), [genType, modality, references]);
  const draft = useMemo(() => ({
    schemaVersion: "1" as const,
    projectId: projectId ?? "local-canvas",
    nodeId: node.id,
    nodeKind: modality,
    modality,
    operation: "generate" as const,
    prompt: prompt || undefined,
    references: composerReferences,
    modelId: effectiveModel,
    parameters: {
      generationType: isVideo ? genType : undefined,
      image: isImage ? imageSettings : undefined,
      video: isVideo ? videoSettings : undefined,
      autoValidateAssets: advanced.autoValidateAssets,
      autoLinkReferences: advanced.autoLinkReferences,
      marks: markOn ? marks.map(({ referenceId, x, y, w, h }) => ({ referenceId, x, y, w, h })) : undefined,
      effectId: selectedEffect?.id,
      cameraMoveId: selectedCamera?.id,
      styleId: selectedStyle?.id,
      effectPrompt: selectedEffect?.promptPayload?.promptFragment,
      cameraPrompt: selectedCamera?.promptPayload?.promptFragment,
      stylePrompt: selectedStyle?.promptPayload?.promptFragment,
      workspaceNodes: pickableNodes.slice(0, 80).map((item) => ({ id: item.id, title: item.title, kind: modalityFor(item) })),
    },
  }), [advanced.autoLinkReferences, advanced.autoValidateAssets, composerReferences, effectiveModel, genType, imageSettings, isImage, isVideo, markOn, marks, modality, node.id, pickableNodes, projectId, prompt, selectedCamera, selectedEffect, selectedStyle, videoSettings]);

  useEffect(() => {
    onReferencePickModeChange?.(referenceOn);
    return () => onReferencePickModeChange?.(false);
  }, [onReferencePickModeChange, referenceOn]);
  const lockedModel = Boolean(selectedStyle?.modelConstraints?.length);
  const handleSubmissionChange = (submission: ComposerSubmission) => {
    onSubmissionChange?.(submission, prompt);
    if (submission.status !== "succeeded") return;
    const submissionId = submission.submissionId || `local_${Date.now()}`;
    for (const item of [selectedEffect, selectedCamera, selectedStyle]) {
      if (item) void reportCreativeCatalogUsage(item.id, submissionId, node.id).catch(() => undefined);
    }
    for (const row of submission.result?.linkedReferences ?? []) {
      const sourceNodeId = typeof row?.sourceNodeId === "string" ? row.sourceNodeId : "";
      if (sourceNodeId) onAddReferenceFromNode?.(sourceNodeId as WorkflowNodeId);
    }
  };
  const applyTranslatedResult = (submission: ComposerSubmission) => {
    if (submission.status !== "succeeded") return;
    const translated = submission.result?.markdown
      ?? (submission.result?.richText ? extractRichTextPlainText(submission.result.richText as RichTextDocument) : "");
    if (!translated) return;
    setPrompt(translated);
    if (!isText) onPromptCommit(translated);
  };
  const { quote, submission, isQuoteExpired, canSubmit, submit, translate } = useComposerGeneration({
    draft, enabled: Boolean(prompt.trim() || composerReferences.length), modelCreditCost: currentModelItem?.creditCost,
    onSubmissionChange: handleSubmissionChange,
    onOperationResult: (operation, result) => { if (operation === "translate") applyTranslatedResult(result); },
  });

  useEffect(() => {
    setPrompt(getComposerPrompt(node));
    setExpanded(false); setShowModel(false); setShowSettings(false); setShowGenType(false);
    setReferenceOn(false); setMarkOn(false); setCatalogOpen(null);
    setSelectedEffect(null); setSelectedCamera(null); setSelectedStyle(null); setMarks([]); setAssetPickerOpen(false);
  }, [node.id]);

  useEffect(() => {
    let cancelled = false;
    setRemoteModels(null);
    void listComposerModels(modality)
      .then((catalog) => { if (!cancelled) setRemoteModels(catalog); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [modality]);

  useEffect(() => {
    if (!generationTypes.some((type) => type.value === genType)) setGenType(generationTypes[0]?.value ?? "text-to-video");
  }, [genType, generationTypes]);

  useEffect(() => {
    if (!expanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const move = (event: PointerEvent) => {
      const draft = expandedResizeRef.current;
      if (!draft) return;
      const delta = resizeDelta(draft.edge, event.clientX - draft.startX, event.clientY - draft.startY);
      setExpandedSize({
        width: Math.max(520, Math.min(window.innerWidth - 32, draft.width + delta.width)),
        height: Math.max(360, Math.min(window.innerHeight - 32, draft.height + delta.height)),
      });
    };
    const up = () => { expandedResizeRef.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      expandedResizeRef.current = null;
    };
  }, [expanded]);

  const commit = () => { if (!isText) onPromptCommit(prompt); };
  const handleSend = () => { commit(); void submit(); };
  const handleTranslate = async () => {
    await translate();
  };
  const insertToken = (token: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const next = `${prompt.slice(0, start)}${token}${prompt.slice(textarea.selectionEnd)}`;
    setPrompt(next);
    onPromptCommit(next);
    requestAnimationFrame(() => { textarea.focus(); textarea.setSelectionRange(start + token.length, start + token.length); });
  };
  // 快捷 pill：参考/标记 toggle；特效/运镜/风格打开创作目录。
  const onPromptKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (referenceOn && event.key === "@") {
      setAssetPickerOpen(true);
      onReferencePickModeChange?.(true);
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      handleSend();
    }
  };
  const pickAsset = (item: AssetPickItem) => {
    if (item.nodeId) onAddReferenceFromNode?.(item.nodeId as WorkflowNodeId);
    setAssetPickerOpen(false);
  };
  const pickCatalog = (item: CreativeCatalogItem) => {
    if (item.kind === "effect") setSelectedEffect(item);
    else if (item.kind === "camera_move") setSelectedCamera(item);
    else setSelectedStyle(item);
    setCatalogOpen(null);
  };
  const quickRow = (
    <ComposerQuickPills
      isImage={isImage} isVideo={isVideo} isAudio={isAudio}
      referenceOn={referenceOn} setReferenceOn={setReferenceOn}
      markOn={markOn} setMarkOn={setMarkOn}
      selectedEffect={selectedEffect} selectedCamera={selectedCamera} selectedStyle={selectedStyle}
      setSelectedStyle={setSelectedStyle} setCatalogOpen={setCatalogOpen}
      assetPickerOpen={assetPickerOpen} setAssetPickerOpen={setAssetPickerOpen}
      pickableNodes={pickableNodes} assetLibrary={assetLibrary} onPickAsset={pickAsset} insertToken={insertToken}
    />
  );
  const bottomBar = <ComposerBottomBar isText={isText} isImage={isImage} isVideo={isVideo} isAudio={isAudio} prompt={prompt} models={composerModels} currentModel={effectiveModel ?? currentModel} onSwitchModel={lockedModel ? () => undefined : onSwitchModel} showModel={showModel} setShowModel={lockedModel ? () => undefined : setShowModel} showSettings={showSettings} setShowSettings={setShowSettings} showGenType={showGenType} setShowGenType={setShowGenType} imageSettings={imageSettings} setImageSettings={setImageSettings} videoSettings={videoSettings} setVideoSettings={setVideoSettings} genType={genType} setGenType={setGenType} settingsLabel={lockedModel ? `${settingsLabel ?? ""} · 风格锁模型` : settingsLabel} onSend={handleSend} onTranslate={handleTranslate} quote={quote} submission={submission} estimatedCredits={currentModelItem?.creditCost ?? null} canSubmit={canSubmit} generationTypes={generationTypes} advanced={advanced} onAdvancedChange={setAdvanced} />;
  const statusLabel = submission.status === "failed" ? (submission.error ?? "生成失败") : null;
  const mentionOptions = composerReferences.map((reference) => ({ id: reference.referenceId, label: reference.sourceTitle, kind: reference.sourceKindLabel }));

  if (expanded) return <>
    <div className="fixed inset-0 z-[600] bg-[rgba(0,0,0,.5)]" role="presentation" onClick={() => setExpanded(false)} />
    <div className="fixed left-1/2 top-1/2 z-[601] flex max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar shadow-[0_24px_80px_rgba(0,0,0,.3)]" style={{ width: expandedSize.width, height: expandedSize.height }} role="dialog" aria-modal="true" aria-label={`${node.title} 展开编辑`} data-composer-expanded onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setExpanded(false); } }} tabIndex={-1}>
      <ExpandedResizeHandles onStart={(edge, event) => { event.preventDefault(); event.stopPropagation(); expandedResizeRef.current = { edge, startX: event.clientX, startY: event.clientY, width: expandedSize.width, height: expandedSize.height }; }} />
      <button type="button" className="bg-surface-toolbar absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-lg text-[#919191] transition-[background-color,color,transform] duration-150 hover:bg-[#303030] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]" onClick={() => setExpanded(false)} aria-label="收起编辑"><Minimize2 className="size-3.5" /></button>
      <div className="min-h-0 flex-1 px-3 py-3">
        {isText ? <ComposerTextInput value={prompt} placeholder="写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。" mentions={mentionOptions} expanded autoFocus className="relative flex size-full min-h-0 flex-col overflow-hidden rounded-xl p-2" onChange={setPrompt} onSubmit={handleSend} /> : <textarea ref={textareaRef} value={prompt} autoFocus onChange={(event) => { setPrompt(event.target.value); onPromptCommit(event.target.value); }} onKeyDown={onPromptKeyDown} placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"} className="size-full resize-none rounded-xl bg-transparent px-2 py-2 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-[#525252]" />}
      </div>
      <div className="shrink-0 px-2 pb-2">{bottomBar}</div>
    </div>
    {catalogOpen ? <CreativeCatalogModal open kind={catalogOpen} onClose={() => setCatalogOpen(null)} onSelect={pickCatalog} /> : null}
  </>;

  // 高度对齐 §11.22.2 live：文本 149.6px；媒体（带快捷行）192px；引用区出现时改用 min-h 自然增高。
  const heightClass = isText
    ? (composerReferences.length ? "min-h-[201.6px]" : "h-[149.6px]")
    : (composerReferences.length ? "min-h-[244px]" : "h-[192px]");
  return <>
    <ComposerSurface className={`w-[660px] min-w-[660px] max-w-[660px] ${heightClass}`} data-node-local-composer data-generator-card data-node-id={node.id} style={style} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <ComposerReferenceCards references={composerReferences} marks={marks} markMode={markOn} onRemove={(edgeId) => onRemoveReference?.(edgeId)} onMarksChange={setMarks} />
      {!isText ? <div className="flex items-center gap-1 px-2 pb-1 pt-2">{quickRow}<div className="min-w-0 flex-1" /><ComposerIconButton label="展开" onClick={() => setExpanded(true)}><Maximize2 className="size-3.5" /></ComposerIconButton><ComposerIconButton label="关闭" onClick={onClose}><X className="size-3.5" /></ComposerIconButton></div> : null}
      <div className="flex min-h-0 flex-1 flex-col p-2"><div className="flex items-center gap-2 pl-1 pt-1" /><div className="relative flex min-h-0 flex-1 gap-1">{isText ? <ComposerTextInput value={prompt} placeholder="写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。" mentions={mentionOptions} className="relative flex-1 overflow-hidden rounded-xl p-2 min-h-20" onChange={setPrompt} onSubmit={handleSend} /> : <textarea ref={textareaRef} value={prompt} onChange={(event) => { setPrompt(event.target.value); if (!isText) onPromptCommit(event.target.value); }} onBlur={commit} onKeyDown={onPromptKeyDown} placeholder={isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…"} className="block min-h-[80px] max-h-[100px] w-full resize-y rounded-xl bg-transparent px-3 py-2 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-[#525252] focus-visible:ring-1 focus-visible:ring-white/20" aria-label={`${node.title} 提示词`} />}</div><div className="sr-only" aria-live="polite">{prompt ? "" : "请输入提示词"}</div></div>{isText ? <ComposerIconButton label="展开编辑" className="absolute right-2 top-2 z-10" onClick={() => setExpanded(true)}><Maximize2 className="size-3.5" /></ComposerIconButton> : null}
      {statusLabel || isQuoteExpired ? <div className="px-3 pb-1 text-[10px] text-[#777c85]" aria-live="polite">{statusLabel ?? "报价已过期"}</div> : null}
      {bottomBar}
    </ComposerSurface>
    {catalogOpen ? <CreativeCatalogModal open kind={catalogOpen} onClose={() => setCatalogOpen(null)} onSelect={pickCatalog} /> : null}
  </>;
}

function ExpandedResizeHandles({ onStart }: { onStart: (edge: ExpandedResizeEdge, event: ReactPointerEvent<HTMLButtonElement>) => void }) {
  const handles: Array<{ edge: ExpandedResizeEdge; className: string; label: string }> = [
    { edge: "top", className: "inset-x-3 top-0 h-2 cursor-ns-resize", label: "调整展开面板高度" },
    { edge: "right", className: "inset-y-3 right-0 w-2 cursor-ew-resize", label: "调整展开面板宽度" },
    { edge: "bottom", className: "inset-x-3 bottom-0 h-2 cursor-ns-resize", label: "调整展开面板高度" },
    { edge: "left", className: "inset-y-3 left-0 w-2 cursor-ew-resize", label: "调整展开面板宽度" },
    { edge: "top-left", className: "left-0 top-0 size-3 cursor-nwse-resize", label: "调整展开面板大小" },
    { edge: "top-right", className: "right-0 top-0 size-3 cursor-nesw-resize", label: "调整展开面板大小" },
    { edge: "bottom-left", className: "bottom-0 left-0 size-3 cursor-nesw-resize", label: "调整展开面板大小" },
    { edge: "bottom-right", className: "bottom-0 right-0 size-3 cursor-nwse-resize", label: "调整展开面板大小" },
  ];
  return <>{handles.map((handle) => <button key={handle.edge} type="button" aria-label={handle.label} data-composer-resize-handle className={`absolute z-20 bg-transparent ${handle.className}`} onPointerDown={(event) => onStart(handle.edge, event)} />)}</>;
}
