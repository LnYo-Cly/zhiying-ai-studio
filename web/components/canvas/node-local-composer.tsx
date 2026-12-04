"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ComposerDraft, ModelCatalogItem, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { extractRichTextPlainText, type RichTextDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { pickLockedModel } from "./composer-style-lock";
import { ComposerBottomBar } from "./node-local-composer-bottom-bar";
import { ComposerReferenceCards, type ComposerMark } from "./composer-reference-cards";
import type { AssetPickItem } from "./composer-asset-picker";
import { ComposerRichInput } from "./composer-rich-input";
import { ComposerSurface } from "./composer-shell";
import { ComposerHeader } from "./composer-header";
import { useComposerGeneration } from "./use-composer-generation";
import { referenceAutolinkItems, referenceEdgeTokens, remapComposerReferenceSlots } from "./composer-reference-utils";
import {
  applyImageRatioChoice, applyWorkbenchImagePreset, buildComposerDraft, DRAFT_VIDEO_QUALITY, getAvailableGenerationTypes, getComposerModels,
  type ComposerSettingsPatch, getComposerPrompt, imageOptions, type NodeLocalComposerProps, pickDraftModel, seedImageSettings, seedVideoSettings,
  type ImageSettings, type VideoSettings,
} from "./node-local-composer-types";
import { GenerationConfirmLayer } from "./generation-confirm-card";
import { useVideoGenType } from "./use-video-gen-type";
import { useWorkbenchTool } from "./use-workbench-tool";
import dynamic from "next/dynamic";
// 特效/风格/运镜广场：低频大弹层 lazy（打开时才拉 chunk）。
const CreativeCatalogModal = dynamic(() => import("./creative-catalog-modal").then((m) => m.CreativeCatalogModal), { ssr: false });
const PromptOptimizerOverlay = dynamic(() => import("./prompt-optimizer-overlay").then((m) => m.PromptOptimizerOverlay), { ssr: false });
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import { reportCreativeCatalogUsage } from "@/lib/zhiying/creative-catalog-api";
import { ComposerQuickPills } from "./composer-quick-pills";
import { ComposerPresetChips } from "./composer-preset-chips";
import { ComposerExpandedOverlay } from "./composer-expanded-overlay";
import { useComposerMentions } from "./use-composer-mentions";
import { useComposerExpanded } from "./use-composer-expanded";
import { useReferenceImageRatio } from "./use-reference-image-ratio";
import { WorkbenchSwitchConfirm } from "./workbench-switch-confirm";
import { COMPOSER_SCREEN_WIDTH } from "./composer-geometry";
import { DraftPromoteBanner, resolvePromoteTarget } from "./draft-promote-banner";
import { buildVisualAnchors } from "./visual-anchor-summary";
import { VisualAnchorBar } from "./visual-anchor-bar";

export type { PromptTarget } from "./node-local-composer-types";
export { isLocalComposerNode } from "./node-local-composer-types";

function modalityFor(node: WorkflowNode) { return node.kind === "image" || node.kind === "video" || node.kind === "audio" ? node.kind : "text" as const; }

export function NodeLocalComposer({
  node, projectId, models, currentModel, references = [], pickableNodes = [], assetLibrary,
  onRemoveReference, onAddReferenceFromNode, onAddReferenceFromAsset, onReferencePickModeChange, onClose,
  onPromptCommit, onSwitchModel, onSubmissionChange, onPromoteDraft, onTokenFocus, onSettingsCommit, screenWidth = COMPOSER_SCREEN_WIDTH, style,
}: NodeLocalComposerProps) {
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const [externalSyncVersion, setExternalSyncVersion] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [imageSettings, setImageSettings] = useState<ImageSettings>(() => seedImageSettings(node));
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(() => seedVideoSettings(node));
  const [draftMode, setDraftMode] = useState(false);
  const [mutedAnchorIds, setMutedAnchorIds] = useState<string[]>([]);
  const [showGenType, setShowGenType] = useState(false);
  const { expanded, setExpanded, expandedSize, startResize } = useComposerExpanded();
  const applyProgrammaticPrompt = (next: string) => { setPrompt(next); setExternalSyncVersion((version) => version + 1); };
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
  const isText = node.kind === "text";
  const isImage = node.kind === "image";
  const isVideo = node.kind === "video";
  const isAudio = node.kind === "audio";
  const modality = modalityFor(node);
  const composerModels = useMemo(() => getComposerModels(remoteModels ?? models, node.kind), [models, node.kind, remoteModels]);
  const effectiveModel = composerModels.some((model) => model.id === currentModel) ? currentModel : composerModels[0]?.id;
  const currentModelItem = composerModels.find((model) => model.id === effectiveModel);
  const imageParamOptions = imageOptions(currentModelItem);
  const generationTypes = useMemo(() => getAvailableGenerationTypes(composerModels, effectiveModel ?? currentModel), [composerModels, currentModel, effectiveModel]);
  const modelIgnoresSize = currentModelItem?.metadata?.ignoresAspectRatio === true;
  // G14 草稿模式：同 provider 最低成本模型计费；正片模型记进 payload 供「生成本编」。
  const draftModelItem = isVideo && draftMode ? pickDraftModel(composerModels, currentModelItem) : undefined;
  const billingModelItem = draftModelItem ?? currentModelItem;
  const settingsLabel = isImage ? (modelIgnoresSize ? `${imageSettings.count}张` : `${imageSettings.ratio} · ${imageSettings.resolution.toUpperCase()} · ${imageSettings.count}张`) : isVideo ? `${draftMode ? `草稿 · ` : ""}${videoSettings.ratio} · ${(draftMode ? DRAFT_VIDEO_QUALITY : videoSettings.quality).toUpperCase()} · ${videoSettings.durationSeconds}s` : null;
  const hasImageRef = references.some((reference) => reference.sourceNodeKind === "image");
  const { genType, setGenType, genTypeHint, resetGenType } = useVideoGenType(isVideo, generationTypes, hasImageRef);
  // 参数改动：先落 React state（本次请求用），再同步节点 content（打组运行/重试/重拍按 content 重建请求；只留 state 会回落默认值）。
  const commitSettings = (patch: ComposerSettingsPatch) => { if (patch.imageSettings) setImageSettings(patch.imageSettings); if (patch.videoSettings) setVideoSettings(patch.videoSettings); if (patch.genType) setGenType(patch.genType); onSettingsCommit?.(patch); };
  const commitImageSettings = (value: ImageSettings) => commitSettings({ imageSettings: value });
  const chooseImageSettings = (value: ImageSettings) => commitImageSettings(applyImageRatioChoice(imageSettings, value));
  const applyWorkbenchPreset = (preset?: { ratio?: string; resolution?: "1k" | "2k" | "4k"; count?: 1 | 2 | 3 | 4 }) => {
    const next = isImage ? applyWorkbenchImagePreset(imageSettings, preset) : null;
    if (next) commitImageSettings(next);
  };
  const composerReferences = useMemo(() => remapComposerReferenceSlots(references, modality, genType), [genType, modality, references]);
  const workbench = useWorkbenchTool({ nodeId: node.id, prompt, references: composerReferences, setPrompt: applyProgrammaticPrompt, onPromptCommit, onApplyPreset: applyWorkbenchPreset });
  useReferenceImageRatio({ imageSettings, references: composerReferences, pickableNodes, assetLibrary, allowedRatios: imageParamOptions.ratios, disabled: modelIgnoresSize || !isImage, onChange: commitImageSettings });
  // AutoLink 候选 = 已连接引用（kind 用 produces 资源类型，别名与行内 @token 同真源）。
  const autolinkItems = useMemo(() => referenceAutolinkItems(composerReferences), [composerReferences]);
  // I 引用语法：每条入边 → 一个行内 @token（按类型编号，与引用卡一一对应）。
  const edgeTokens = useMemo(() => referenceEdgeTokens(composerReferences), [composerReferences]);
  const visualAnchors = useMemo(() => buildVisualAnchors({ references: composerReferences, nodes: pickableNodes, selectedStyle }), [composerReferences, pickableNodes, selectedStyle]);
  const activeVisualAnchors = useMemo(() => visualAnchors.filter((item) => !mutedAnchorIds.includes(item.id)), [mutedAnchorIds, visualAnchors]);
  const toggleVisualAnchor = (anchorId: string) => setMutedAnchorIds((prev) => (prev.includes(anchorId) ? prev.filter((id) => id !== anchorId) : [...prev, anchorId]));
  const promoteTarget = useMemo(() => resolvePromoteTarget(node, videoSettings, composerModels, currentModelItem), [composerModels, currentModelItem, node, videoSettings]);
  const draftBase = useMemo(() => ({
    node, projectId, modality, prompt, references: composerReferences, modelId: effectiveModel, genType,
    imageSettings, videoSettings, advanced, markOn, marks,
    selectedEffect, selectedCamera, selectedStyle, selectedWorkbenchTool: workbench.selected, pickableNodes, modelIgnoresSize,
    visualAnchors: activeVisualAnchors,
  }), [activeVisualAnchors, advanced, composerReferences, effectiveModel, genType, imageSettings, markOn, marks, modality, modelIgnoresSize, node, pickableNodes, projectId, prompt, selectedCamera, selectedEffect, selectedStyle, videoSettings, workbench.selected]);
  const draft: Omit<ComposerDraft, "clientRequestId"> = useMemo(() => buildComposerDraft({ ...draftBase, draftMode, draftModelId: draftModelItem?.id }), [draftBase, draftMode, draftModelItem?.id]);

  useEffect(() => {
    onReferencePickModeChange?.(referenceOn);
    return () => onReferencePickModeChange?.(false);
  }, [onReferencePickModeChange, referenceOn]);
  const lockedModel = Boolean(selectedStyle?.modelConstraints?.length);
  // 显式派生标志：点击「生成到新节点」或「一键生成正片」置位，随首个 submission 生效；
  // 后续轮询经 submissionId owner 路由自然回落到派生节点（幂等）。
  const deriveNextRef = useRef(false);
  const handleSubmissionChange = (submission: ComposerSubmission, submittedDraft?: Omit<ComposerDraft, "clientRequestId">) => {
    const derive = deriveNextRef.current;
    deriveNextRef.current = false;
    onSubmissionChange?.(submission, prompt, submittedDraft ?? draft, derive ? { deriveToNewNode: true } : undefined);
    if (submission.status !== "succeeded") return;
    const submissionId = submission.submissionId || `local_${Date.now()}`;
    for (const item of [selectedEffect, selectedCamera, selectedStyle, workbench.selected]) {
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
    applyProgrammaticPrompt(translated);
    if (!isText) onPromptCommit(translated);
  };
  const { quote, submission, pendingConfirm, isQuoteExpired, canSubmit, submit, confirmPendingGeneration, cancelPendingGeneration, translate } = useComposerGeneration({
    draft, enabled: Boolean(prompt.trim() || composerReferences.length) && !workbench.gap, modelCreditCost: billingModelItem?.creditCost, visualAnchors: activeVisualAnchors,
    onSubmissionChange: handleSubmissionChange,
    onOperationResult: (operation, result) => { if (operation === "translate") applyTranslatedResult(result); },
  });

  useEffect(() => {
    setPrompt(getComposerPrompt(node));
    setExpanded(false); setShowSettings(false); setShowGenType(false);
    setReferenceOn(false); setMarkOn(false); setCatalogOpen(null); setDraftMode(false); setMutedAnchorIds([]);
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

  const commit = () => { if (!isText) onPromptCommit(prompt); };
  const handleSend = () => { deriveNextRef.current = false; commit(); void submit(); };
  const handleSendToNewNode = () => {
    if (!canSubmit) return;
    deriveNextRef.current = true;
    commit();
    // submit 提前返回/失败时不发 submission 事件——清旗防污染下次发送。
    void submit().then((result) => { if (!result) deriveNextRef.current = false; });
  };
  const handlePromoteDraft = () => {
    if (!promoteTarget || !canSubmit) return;
    const finalDraft = buildComposerDraft({ ...draftBase, modelId: promoteTarget.modelId ?? effectiveModel, videoSettings: { ...videoSettings, quality: promoteTarget.quality }, draftMode: false });
    commit();
    if (onPromoteDraft) { onPromoteDraft(finalDraft); return; }
    deriveNextRef.current = true;
    void submit(finalDraft).then((result) => { if (!result) deriveNextRef.current = false; });
  };
  const handleTranslate = async () => { await translate(); };
  const insertToken = (token: string) => {
    const next = `${prompt}${token}`;
    applyProgrammaticPrompt(next);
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
    const apply: Record<CreativeCatalogKind, (row: CreativeCatalogItem) => void> = { effect: setSelectedEffect, camera_move: setSelectedCamera, workbench_tool: workbench.select, style_preset: (row) => { setSelectedStyle(row); applyStyleModelLock(row); } };
    apply[item.kind](item);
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
    setSelectedStyle={setSelectedStyle} setCatalogOpen={setCatalogOpen} selectedTool={workbench.selected} onClearTool={workbench.clear}
    assetPickerOpen={assetPickerOpen} setAssetPickerOpen={setAssetPickerOpen}
    pickableNodes={pickableNodes} assetLibrary={assetLibrary} onPickAsset={pickAsset} insertToken={insertToken}
  />;
  const workbenchConfirm = workbench.pendingSwitch ? <WorkbenchSwitchConfirm
    item={workbench.pendingSwitch.item}
    onReplace={workbench.confirmReplace}
    onAppend={workbench.confirmAppend}
    onCancel={workbench.cancelSwitch}
  /> : null;
  const bottomBar = <>{workbenchConfirm}<ComposerBottomBar isImage={isImage} isVideo={isVideo} isAudio={isAudio} prompt={prompt} models={composerModels} currentModel={effectiveModel ?? currentModel} onSwitchModel={onSwitchModel} modelLocked={lockedModel} showSettings={showSettings} setShowSettings={setShowSettings} showGenType={showGenType} setShowGenType={setShowGenType} imageSettings={imageSettings} setImageSettings={chooseImageSettings} videoSettings={videoSettings} setVideoSettings={(value) => commitSettings({ videoSettings: value })} genType={genType} setGenType={(value) => commitSettings({ genType: value })} settingsLabel={lockedModel ? `${settingsLabel ?? ""} · 风格锁模型` : settingsLabel} onSend={handleSend} onSendToNewNode={handleSendToNewNode} onTranslate={handleTranslate} onOptimize={() => setOptimizeOpen(true)} quote={quote} submission={submission} estimatedCredits={billingModelItem?.creditCost ?? null} canSubmit={canSubmit} generationTypes={generationTypes} advanced={advanced} onAdvancedChange={setAdvanced} modelIgnoresSize={modelIgnoresSize} imageOptions={imageParamOptions} draftMode={draftMode} onDraftModeChange={setDraftMode} draftModelName={draftModelItem?.displayName} finalCredits={currentModelItem?.creditCost ?? null} /></>;
  // G8 确认卡：报价就绪挂起 → 放行才提交；标签从待确认草稿取，避免草稿升正片时误显「草稿 ·」。
  const confirmModelName = (pendingConfirm?.draft.modelId ? composerModels.find((m) => m.id === pendingConfirm.draft.modelId)?.displayName : undefined) ?? billingModelItem?.displayName ?? "";
  const confirmLayer = <GenerationConfirmLayer fixed={expanded} pending={pendingConfirm} modelLabel={`${pendingConfirm?.draft.parameters.draft ? "草稿 · " : ""}${confirmModelName}`} onConfirm={() => void confirmPendingGeneration()} onCancel={() => { deriveNextRef.current = false; cancelPendingGeneration(); }} />;
  const optimizerOverlay = optimizeOpen ? <PromptOptimizerOverlay prompt={prompt} generationMode={modality} targetModel={billingModelItem?.displayName ?? effectiveModel} references={composerReferences.map((reference) => ({ kind: reference.sourceNodeKind, title: reference.sourceTitle, slot: reference.slot, ordinal: reference.ordinal }))} onAdopt={(text) => { applyProgrammaticPrompt(text); if (!isText) onPromptCommit(text); }} onClose={() => setOptimizeOpen(false)} /> : null;
  const statusLabel = submission.status === "failed" ? (submission.error ?? "生成失败") : workbench.gap;
  const { mentionItems: mentionOptions, onPickMention } = useComposerMentions({ pickableNodes, assetLibrary, paramSource: { modality, models: composerModels, generationTypes, imageSettings, videoSettings }, imageSettings, setImageSettings: chooseImageSettings, videoSettings, setVideoSettings: (value) => commitSettings({ videoSettings: value }), setGenType: (value) => commitSettings({ genType: value }), onSwitchModel, onAddReferenceFromNode, onAddReferenceFromAsset });
  const promptPlaceholder = isText
    ? "写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。"
    : isAudio ? "输入要合成的文本" : isVideo ? "描述你想要生成的画面内容，@引用素材" : "描述要生成的内容…";
  // TipTap 输入：@token 内嵌 prompt，key=node.id 承接
  // 「切节点重播种、同节点编辑不回灌」的既有语义（此前受控 textarea 靠 effect 重置）。
  const promptField = (
    <ComposerRichInput
      key={node.id}
      initialPrompt={prompt}
      placeholder={promptPlaceholder}
      mentionItems={mentionOptions}
      autolinkItems={autolinkItems}
      edgeTokens={edgeTokens}
      externalPrompt={prompt}
      externalSyncVersion={externalSyncVersion}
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
        onResizeStart={startResize}
      />
    );
  }

  // 高度：含头部行（28px）——文本 178px；媒体 220px；出现引用/锚点/草稿升级条时改用 min-h 自然增高。
  const hasExtras = Boolean(composerReferences.length || visualAnchors.length || promoteTarget);
  const heightClass = isText ? (hasExtras ? "min-h-[230px]" : "min-h-[178px]") : (hasExtras ? "min-h-[272px]" : "min-h-[220px]");
  return <>
    <ComposerSurface className={heightClass} data-node-local-composer data-generator-card data-node-id={node.id} style={{ width: screenWidth, minWidth: screenWidth, maxWidth: screenWidth, ...style }} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <ComposerHeader modality={modality} referenceCount={composerReferences.length} onExpand={() => setExpanded(true)} onClose={onClose} />
      {promoteTarget ? <DraftPromoteBanner targetQuality={promoteTarget.quality} targetModelName={promoteTarget.modelName} busy={submission.status === "queued" || submission.status === "running"} disabled={!canSubmit} onPromote={handlePromoteDraft} /> : null}
      <ComposerReferenceCards references={composerReferences} marks={marks} markMode={markOn} projectId={projectId} onRemove={(edgeId) => onRemoveReference?.(edgeId)} onMarksChange={setMarks} onFocus={(reference) => onTokenFocus?.({ nodeId: reference.sourceNodeId, edgeId: reference.edgeId })} />
      <VisualAnchorBar anchors={visualAnchors} mutedIds={mutedAnchorIds} onToggle={toggleVisualAnchor} />
      {!isText ? <div className="flex items-center gap-1 px-3 pb-1" data-composer-action-row>{quickRow}{isImage ? <ComposerPresetChips compact prompt={prompt} onPrefill={(text) => { applyProgrammaticPrompt(text); onPromptCommit(text); }} /> : null}</div> : null}
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-2">
        <div className="relative flex min-h-0 flex-1 gap-1">{promptField}</div>
        <div className="sr-only" aria-live="polite">{prompt ? "" : "请输入提示词"}</div>
      </div>
      {statusLabel || isQuoteExpired || genTypeHint ? <div className="px-3 pb-1 text-[10px] text-ink-floor" aria-live="polite">{statusLabel ?? genTypeHint ?? "报价已过期"}</div> : null}
      {bottomBar}
      {pendingConfirm ? confirmLayer : null}
    </ComposerSurface>
    {catalogOpen ? <CreativeCatalogModal open kind={catalogOpen} onClose={() => setCatalogOpen(null)} onSelect={pickCatalog} /> : null}
    {optimizerOverlay}
  </>;
}
