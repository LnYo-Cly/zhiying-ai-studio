"use client";

import { Maximize2, X } from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { ComposerDraft, ModelCatalogItem, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { extractRichTextPlainText, type RichTextDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { pickLockedModel } from "./composer-style-lock";
import { ComposerBottomBar } from "./node-local-composer-bottom-bar";
import { ComposerReferenceCards, type ComposerMark, type ComposerReferenceCard } from "./composer-reference-cards";
import type { AssetPickItem } from "./composer-asset-picker";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { ComposerRichInput } from "./composer-rich-input";
import { ComposerIconButton, ComposerSurface } from "./composer-shell";
import { useComposerGeneration } from "./use-composer-generation";
import { referenceAutolinkItems, referenceEdgeTokens, remapComposerReferenceSlots } from "./composer-reference-utils";
import {
  buildComposerDraft, DEFAULT_VIDEO_SETTINGS, DRAFT_VIDEO_QUALITY, getAvailableGenerationTypes, getComposerModels,
  getComposerPrompt, pickDraftModel, seedImageSettings, type ImageSettings, type PromptTarget, type VideoSettings,
} from "./node-local-composer-types";
import { GenerationConfirmLayer } from "./generation-confirm-card";
import { useVideoGenType } from "./use-video-gen-type";
import dynamic from "next/dynamic";
// 特效/风格/运镜广场：低频大弹层 lazy（打开时才拉 chunk）。
const CreativeCatalogModal = dynamic(() => import("./creative-catalog-modal").then((m) => m.CreativeCatalogModal), { ssr: false });
const PromptOptimizerOverlay = dynamic(() => import("./prompt-optimizer-overlay").then((m) => m.PromptOptimizerOverlay), { ssr: false });
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import { reportCreativeCatalogUsage } from "@/lib/zhiying/creative-catalog-api";
import { ComposerQuickPills } from "./composer-quick-pills";
import { ComposerPresetChips } from "./composer-preset-chips";
import { ComposerExpandedOverlay, resizeDelta, type ExpandedResizeDraft } from "./composer-expanded-overlay";
import { useComposerMentions } from "./use-composer-mentions";
import { COMPOSER_SCREEN_WIDTH } from "./composer-geometry";

export type { PromptTarget } from "./node-local-composer-types";
export { isLocalComposerNode } from "./node-local-composer-types";

function modalityFor(node: WorkflowNode) { return node.kind === "image" || node.kind === "video" || node.kind === "audio" ? node.kind : "text" as const; }

const EXPANDED_DEFAULT_SIZE = { width: 800, height: 582.5 };

export function NodeLocalComposer({
  node, projectId, models, currentModel, references = [], pickableNodes = [], assetLibrary,
  onRemoveReference, onAddReferenceFromNode, onAddReferenceFromAsset, onReferencePickModeChange, onClose,
  onPromptCommit, onSwitchModel, onSubmissionChange, onTokenFocus, screenWidth = COMPOSER_SCREEN_WIDTH, style,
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
  /** CMP-01: asset library / character pick → spawn image node + reference edge. */
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onReferencePickModeChange?: (active: boolean) => void;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onExpandTextEditor?: () => void;
  /** @deprecated Media submission now stays on the current node via Composer v1. */
  onCreateOutput?: (target: PromptTarget, prompt: string) => void;
  onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void;
  onSubmissionChange?: (submission: ComposerSubmission, prompt: string, draft: Omit<ComposerDraft, "clientRequestId">, options?: { deriveToNewNode?: boolean }) => void;
  /** I 引用语法：点引用卡/行内 token → 高亮对应上游节点与边。 */
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
  screenWidth?: number;
  style?: CSSProperties;
}) {
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const [showModel, setShowModel] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imageSettings, setImageSettings] = useState<ImageSettings>(() => seedImageSettings(node));
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);
  const [draftMode, setDraftMode] = useState(false);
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
  const [optimizeOpen, setOptimizeOpen] = useState(false);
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
  const modelIgnoresSize = currentModelItem?.metadata?.ignoresAspectRatio === true;
  // G14 草稿模式：同 provider 最低成本模型计费；正片模型记进 payload 供「生成本编」。
  const draftModelItem = isVideo && draftMode ? pickDraftModel(composerModels, currentModelItem) : undefined;
  const billingModelItem = draftModelItem ?? currentModelItem;
  const settingsLabel = isImage ? (modelIgnoresSize ? `${imageSettings.count}张` : `${imageSettings.ratio} · ${imageSettings.resolution.toUpperCase()} · ${imageSettings.count}张`) : isVideo ? `${draftMode ? `草稿 · ` : ""}${videoSettings.ratio} · ${(draftMode ? DRAFT_VIDEO_QUALITY : videoSettings.quality).toUpperCase()} · ${videoSettings.durationSeconds}s` : null;
  const hasImageRef = references.some((reference) => reference.sourceNodeKind === "image");
  const { genType, setGenType, genTypeHint, resetGenType } = useVideoGenType(isVideo, generationTypes, hasImageRef);
  const composerReferences = useMemo(() => remapComposerReferenceSlots(references, modality, genType), [genType, modality, references]);
  // AutoLink 候选 = 已连接引用（kind 用 produces 资源类型，别名与行内 @token 同真源）。
  const autolinkItems = useMemo(() => referenceAutolinkItems(composerReferences), [composerReferences]);
  // I 引用语法：每条入边 → 一个行内 @token（按类型编号，与引用卡一一对应）。
  const edgeTokens = useMemo(() => referenceEdgeTokens(composerReferences), [composerReferences]);
  const draft: Omit<ComposerDraft, "clientRequestId"> = useMemo(() => buildComposerDraft({
    node, projectId, modality, prompt,
    references: composerReferences, modelId: effectiveModel, genType,
    imageSettings, videoSettings, advanced, markOn, marks,
    selectedEffect, selectedCamera, selectedStyle, pickableNodes, modelIgnoresSize,
    draftMode, draftModelId: draftModelItem?.id,
  }), [advanced, composerReferences, draftMode, draftModelItem?.id, effectiveModel, genType, imageSettings, markOn, modelIgnoresSize, marks, modality, node, pickableNodes, projectId, prompt, selectedCamera, selectedEffect, selectedStyle, videoSettings]);

  useEffect(() => {
    onReferencePickModeChange?.(referenceOn);
    return () => onReferencePickModeChange?.(false);
  }, [onReferencePickModeChange, referenceOn]);
  const lockedModel = Boolean(selectedStyle?.modelConstraints?.length);
  // 显式派生标志：点击「生成到新节点」置位，随首个 submission 生效；
  // 后续轮询经 submissionId owner 路由自然回落到派生节点（幂等）。
  const deriveNextRef = useRef(false);
  const handleSubmissionChange = (submission: ComposerSubmission) => {
    const derive = deriveNextRef.current;
    deriveNextRef.current = false;
    onSubmissionChange?.(submission, prompt, draft, derive ? { deriveToNewNode: true } : undefined);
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
  const { quote, submission, pendingConfirm, isQuoteExpired, canSubmit, submit, confirmPendingGeneration, cancelPendingGeneration, translate } = useComposerGeneration({
    draft, enabled: Boolean(prompt.trim() || composerReferences.length), modelCreditCost: billingModelItem?.creditCost,
    onSubmissionChange: handleSubmissionChange,
    onOperationResult: (operation, result) => { if (operation === "translate") applyTranslatedResult(result); },
  });

  useEffect(() => {
    setPrompt(getComposerPrompt(node));
    setExpanded(false); setShowModel(false); setShowSettings(false); setShowGenType(false);
    setReferenceOn(false); setMarkOn(false); setCatalogOpen(null); setDraftMode(false);
    setSelectedEffect(null); setSelectedCamera(null); setSelectedStyle(null); setMarks([]); setAssetPickerOpen(false);
    resetGenType();
    // 只在换节点时复位；resetGenType 每渲染重建，不可入依赖。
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
  const handleSend = () => { deriveNextRef.current = false; commit(); void submit(); };
  const handleSendToNewNode = () => {
    if (!canSubmit) return;
    deriveNextRef.current = true;
    commit();
    // submit 提前返回/失败时不发 submission 事件——清旗防污染下次发送。
    void submit().then((result) => { if (!result) deriveNextRef.current = false; });
  };
  const handleTranslate = async () => { await translate(); };
  const insertToken = (token: string) => {
    const next = `${prompt}${token}`;
    setPrompt(next);
    onPromptCommit(next);
  };

  const pickAsset = (item: AssetPickItem) => {
    if (item.nodeId) onAddReferenceFromNode?.(item.nodeId as WorkflowNodeId);
    else if (item.assetId) onAddReferenceFromAsset?.({ assetId: item.assetId, label: item.label, previewUrl: item.previewUrl });
    // 无正面图的角色（无 nodeId/assetId）：仅注入名字 token 提供提示词上下文。
    insertToken(`@${item.label} `);
    setAssetPickerOpen(false);
  };
  const applyStyleModelLock = (item: CreativeCatalogItem | null) => {
    const hit = pickLockedModel(item, effectiveModel ?? currentModel, composerModels);
    if (hit) onSwitchModel(hit);
  };
  const pickCatalog = (item: CreativeCatalogItem) => {
    if (item.kind === "effect") setSelectedEffect(item);
    else if (item.kind === "camera_move") setSelectedCamera(item);
    else { setSelectedStyle(item); applyStyleModelLock(item); }
    setCatalogOpen(null);
  };
  useEffect(() => {
    applyStyleModelLock(selectedStyle);
    // 只在风格或模型目录变化时重挂：applyStyleModelLock 是稳定闭包，不进依赖。
  }, [selectedStyle?.id, composerModels]);
  const quickRow = <ComposerQuickPills
    isImage={isImage} isVideo={isVideo} isAudio={isAudio}
    referenceOn={referenceOn} setReferenceOn={setReferenceOn}
    markOn={markOn} setMarkOn={setMarkOn}
    draftOn={draftMode} onDraftToggle={() => setDraftMode((value) => !value)}
    selectedEffect={selectedEffect} selectedCamera={selectedCamera} selectedStyle={selectedStyle}
    setSelectedStyle={setSelectedStyle} setCatalogOpen={setCatalogOpen}
    assetPickerOpen={assetPickerOpen} setAssetPickerOpen={setAssetPickerOpen}
    pickableNodes={pickableNodes} assetLibrary={assetLibrary} onPickAsset={pickAsset} insertToken={insertToken}
  />;
  const bottomBar = <ComposerBottomBar isImage={isImage} isVideo={isVideo} isAudio={isAudio} prompt={prompt} models={composerModels} currentModel={effectiveModel ?? currentModel} onSwitchModel={lockedModel ? () => undefined : onSwitchModel} showModel={showModel} setShowModel={lockedModel ? () => undefined : setShowModel} showSettings={showSettings} setShowSettings={setShowSettings} showGenType={showGenType} setShowGenType={setShowGenType} imageSettings={imageSettings} setImageSettings={setImageSettings} videoSettings={videoSettings} setVideoSettings={setVideoSettings} genType={genType} setGenType={setGenType} settingsLabel={lockedModel ? `${settingsLabel ?? ""} · 风格锁模型` : settingsLabel} onSend={handleSend} onSendToNewNode={handleSendToNewNode} onTranslate={handleTranslate} onOptimize={() => setOptimizeOpen(true)} quote={quote} submission={submission} estimatedCredits={billingModelItem?.creditCost ?? null} canSubmit={canSubmit} generationTypes={generationTypes} advanced={advanced} onAdvancedChange={setAdvanced} modelIgnoresSize={modelIgnoresSize} />;
  // G8 确认卡：报价就绪挂起 → 放行才提交。取消时同时清掉「生成到新节点」派生旗标。
  const confirmLayer = <GenerationConfirmLayer fixed={expanded} pending={pendingConfirm} modelLabel={`${draftMode ? "草稿 · " : ""}${billingModelItem?.displayName ?? ""}`} onConfirm={() => void confirmPendingGeneration()} onCancel={() => { deriveNextRef.current = false; cancelPendingGeneration(); }} />;
  const optimizerOverlay = optimizeOpen ? <PromptOptimizerOverlay prompt={prompt} generationMode={modality} targetModel={billingModelItem?.displayName ?? effectiveModel} references={composerReferences.map((reference) => ({ kind: reference.sourceNodeKind, title: reference.sourceTitle, slot: reference.slot, ordinal: reference.ordinal }))} onAdopt={(text) => { setPrompt(text); if (!isText) onPromptCommit(text); }} onClose={() => setOptimizeOpen(false)} /> : null;
  const statusLabel = submission.status === "failed" ? (submission.error ?? "生成失败") : null;
  const { mentionItems: mentionOptions, onPickMention } = useComposerMentions({ pickableNodes, assetLibrary, paramSource: { modality, models: composerModels, generationTypes }, imageSettings, setImageSettings, videoSettings, setVideoSettings, setGenType, onSwitchModel, onAddReferenceFromNode, onAddReferenceFromAsset });
  const promptPlaceholder = isText
    ? "写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。"
    : isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…";
  // 真 A+B 输入（TipTap）：@token 内嵌 prompt + 上方 chip 管理，key=node.id 承接
  // 「切节点重播种、同节点编辑不回灌」的既有语义（此前受控 textarea 靠 effect 重置）。
  const promptField = (
    <ComposerRichInput
      key={node.id}
      initialPrompt={prompt}
      placeholder={promptPlaceholder}
      mentionItems={mentionOptions}
      autolinkItems={autolinkItems}
      edgeTokens={edgeTokens}
      expanded={expanded}
      autoFocus={expanded || isText}
      className={expanded ? "relative flex size-full min-h-0 flex-col overflow-hidden px-1" : "relative min-h-20 flex-1 overflow-hidden"}
      ariaLabel={`${node.title} 提示词`}
      onPromptChange={(next) => { setPrompt(next); if (!isText) onPromptCommit(next); }}
      onSubmit={handleSend}
      onPickMention={onPickMention}
      onTokenClick={onTokenFocus}
    />
  );

  // 展开态 portal 到 body（见 composer-expanded-overlay）。
  if (expanded) {
    return (
      <ComposerExpandedOverlay
        title={node.title}
        width={expandedSize.width}
        height={expandedSize.height}
        promptField={promptField}
        bottomBar={bottomBar}
        extra={<>
          {pendingConfirm ? confirmLayer : catalogOpen ? <CreativeCatalogModal open kind={catalogOpen} onClose={() => setCatalogOpen(null)} onSelect={pickCatalog} /> : null}
          {optimizerOverlay}
        </>}
        onClose={() => setExpanded(false)}
        onResizeStart={(edge, event) => {
          event.preventDefault();
          event.stopPropagation();
          expandedResizeRef.current = { edge, startX: event.clientX, startY: event.clientY, width: expandedSize.width, height: expandedSize.height };
        }}
      />
    );
  }

  // 高度对齐 §11.22.2 live：文本 149.6px；媒体（带快捷行）192px；引用区出现时改用 min-h 自然增高。
  const heightClass = isText
    ? (composerReferences.length ? "min-h-[201.6px]" : "h-[149.6px]")
    : (composerReferences.length ? "min-h-[244px]" : "h-[192px]");
  return <>
    <ComposerSurface className={heightClass} data-node-local-composer data-generator-card data-node-id={node.id} style={{ width: screenWidth, minWidth: screenWidth, maxWidth: screenWidth, ...style }} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <ComposerReferenceCards references={composerReferences} marks={marks} markMode={markOn} projectId={projectId} onRemove={(edgeId) => onRemoveReference?.(edgeId)} onMarksChange={setMarks} onFocus={(reference) => onTokenFocus?.({ nodeId: reference.sourceNodeId, edgeId: reference.edgeId })} />
      {!isText ? <div className="flex items-center gap-1 px-2 pb-1 pt-2">{quickRow}<div className="min-w-0 flex-1" /><ComposerIconButton label="展开" onClick={() => setExpanded(true)}><Maximize2 className="size-3.5" /></ComposerIconButton><ComposerIconButton label="关闭" onClick={onClose}><X className="size-3.5" /></ComposerIconButton></div> : null}
      <div className="flex min-h-0 flex-1 flex-col p-2">
        {isImage ? <ComposerPresetChips prompt={prompt} onPrefill={(text) => { setPrompt(text); onPromptCommit(text); }} /> : null}
        <div className="relative flex min-h-0 flex-1 gap-1">{promptField}</div>
        <div className="sr-only" aria-live="polite">{prompt ? "" : "请输入提示词"}</div>
        {isText ? <ComposerIconButton label="展开编辑" className="absolute right-2 top-2 z-10" onClick={() => setExpanded(true)}><Maximize2 className="size-3.5" /></ComposerIconButton> : null}
      </div>
      {statusLabel || isQuoteExpired || genTypeHint ? <div className="px-3 pb-1 text-[10px] text-ink-floor" aria-live="polite">{statusLabel ?? genTypeHint ?? "报价已过期"}</div> : null}
      {bottomBar}
      {pendingConfirm ? confirmLayer : null}
    </ComposerSurface>
    {catalogOpen ? <CreativeCatalogModal open kind={catalogOpen} onClose={() => setCatalogOpen(null)} onSelect={pickCatalog} /> : null}
    {optimizerOverlay}
  </>;
}
