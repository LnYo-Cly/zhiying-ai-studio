"use client";

import { useCallback, useMemo } from "react";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import type { ComposerMentionItem } from "./composer-mention-extension";
import { applyComposerParamRef, buildOutputMentionItems, buildParamMentionItems, buildParamSummaryItem, type ComposerParamSource } from "./composer-mention-sources";
import { buildMentionOptions, type ImageSettings, type VideoSettings } from "./node-local-composer-types";

/**
 * W2b @四类：Composer @候选的装配点——节点/资产（buildMentionOptions）+
 * 参数预设/生成物（extraItems），并把「选中」翻译成各类语义：
 *   节点→建引用边；资产→挂资产引用；参数→落 Composer 设置字段；生成物→有 assetId
 *   走资产引用、否则引用产物所在节点。
 * 两个 Composer（node-local / node-task）共用，保证同一语法同一数据源。
 */
export function useComposerMentions(args: {
  pickableNodes: WorkflowNode[];
  assetLibrary: { referenceImages?: { id: unknown; label: string; uri?: string }[] } | null | undefined;
  /** 参数预设源：媒体 Composer 传 modality+models+generationTypes；任务 Composer 留空只出节点/资产/生成物。 */
  paramSource?: ComposerParamSource;
  includeOutputs?: boolean;
  /** 参数落字段的 setter（媒体 Composer 传；任务 Composer 无设置面可不传）。 */
  imageSettings?: ImageSettings;
  setImageSettings?: (value: ImageSettings) => void;
  videoSettings?: VideoSettings;
  setVideoSettings?: (value: VideoSettings) => void;
  setGenType?: (value: VideoGenerationType) => void;
  onSwitchModel?: (modelId: string) => void;
  onAddReferenceFromNode?: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
}) {
  const { pickableNodes, assetLibrary, includeOutputs = true } = args;
  const {
    modality, models, generationTypes,
    imageSettings: paramImageSettings, videoSettings: paramVideoSettings,
  } = args.paramSource ?? {};
  const mentionItems = useMemo<ComposerMentionItem[]>(() => {
    const source = { modality, models, generationTypes, imageSettings: paramImageSettings, videoSettings: paramVideoSettings };
    const summary = buildParamSummaryItem(source);
    const params = buildParamMentionItems(source);
    const outputs = includeOutputs ? buildOutputMentionItems(pickableNodes) : [];
    return buildMentionOptions(pickableNodes, assetLibrary, [...(summary ? [summary] : []), ...params, ...outputs]);
  }, [pickableNodes, assetLibrary, modality, models, generationTypes, includeOutputs, paramImageSettings, paramVideoSettings]);

  const onPickMention = useCallback((item: ComposerMentionItem) => {
    if (item.param) {
      applyComposerParamRef(item.param, {
        imageSettings: args.imageSettings,
        setImageSettings: args.setImageSettings,
        videoSettings: args.videoSettings,
        setVideoSettings: args.setVideoSettings,
        setGenType: args.setGenType,
        onSwitchModel: args.onSwitchModel,
      });
      return;
    }
    if (item.output) {
      if (item.output.assetId) args.onAddReferenceFromAsset?.({ assetId: item.output.assetId, label: item.label, previewUrl: item.previewUrl });
      else args.onAddReferenceFromNode?.(item.output.nodeId as WorkflowNodeId);
      return;
    }
    if (item.nodeId) args.onAddReferenceFromNode?.(item.nodeId as WorkflowNodeId);
    else if (item.assetId) args.onAddReferenceFromAsset?.({ assetId: item.assetId, label: item.label, previewUrl: item.previewUrl });
  }, [args.imageSettings, args.videoSettings, args.setImageSettings, args.setVideoSettings, args.setGenType, args.onSwitchModel, args.onAddReferenceFromNode, args.onAddReferenceFromAsset]);

  return { mentionItems, onPickMention };
}
