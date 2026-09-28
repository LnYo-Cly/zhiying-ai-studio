"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  listComposerModels,
  quoteComposer,
  submitComposer,
} from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerQuote, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { awaitSubmission } from "@/components/canvas/script/use-script-generate";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { createProjectAsset, updateProjectAsset } from "@/lib/zhiying/library-asset-api";
import {
  buildCharacterAssetMetadata,
  buildCharacterPrompt,
  normalizeStyling,
  voiceBindingLabel,
} from "@/lib/zhiying/character-studio";
import type {
  CharacterProfile,
  CharacterStyling,
  CharacterVoiceBinding,
  NodeContent,
  WorkflowNode,
} from "@/lib/zhiying/workflow-model";

/** 设定图画幅候选（角色立绘默认竖幅 3:4）。 */
export const STUDIO_RATIOS = ["3:4", "1:1", "9:16"] as const;
export type StudioRatio = (typeof STUDIO_RATIOS)[number];

const EMPTY_PROFILE: CharacterProfile = {
  name: "", appearance: "", personality: "", voiceRef: "", referenceImages: [],
};

function makeRequestId(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`;
}

/** 项目上下文缺席（本地画布兜底 "local-canvas"）时生成/资产链路不可用。 */
export function hasBackendProject(projectId?: string): boolean {
  return Boolean(projectId && projectId !== "local-canvas");
}

export interface UseCharacterStudioArgs {
  node: WorkflowNode;
  projectId?: string;
  onContentChange: (content: NodeContent) => void;
}

/**
 * 造型工作室状态与动作：参数选择 → prompt → quote/提交轮询 → 预览；
 * 保存 = 写回节点 content + （可选）创建/更新角色资产。
 */
export function useCharacterStudio({ node, projectId, onContentChange }: UseCharacterStudioArgs) {
  const stored = node.content?.kind === "character" ? node.content.profile : EMPTY_PROFILE;
  const backendReady = hasBackendProject(projectId);

  const [styling, setStyling] = useState<CharacterStyling>(() => normalizeStyling(stored.styling));
  const [voice, setVoice] = useState<CharacterVoiceBinding | undefined>(stored.voice);
  const [previewUrl, setPreviewUrl] = useState(stored.previewUrl ?? "");
  const [previewAssetId, setPreviewAssetId] = useState(stored.previewAssetId);
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [modelId, setModelId] = useState<string>();
  const [ratio, setRatio] = useState<StudioRatio>("3:4");
  const [quote, setQuote] = useState<ComposerQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createAsset, setCreateAsset] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const quoteSeq = useRef(0);

  // 图像模型目录（唯一真实模型面；目录空 = 全禁用，生成按钮置灰）
  useEffect(() => {
    let alive = true;
    listComposerModels("image")
      .then((list) => {
        if (!alive) return;
        const enabled = list.filter((m) => m.enabled);
        setModels(enabled);
        setModelId((prev) => prev ?? enabled[0]?.id);
      })
      .catch(() => { if (alive) setError("模型目录加载失败，生成预览不可用"); });
    return () => { alive = false; };
  }, []);

  // 已有设定图资产但 URL 失效（重开）：按 assetId 重签
  useEffect(() => {
    if (!backendReady || !previewAssetId || previewUrl) return;
    let alive = true;
    void resolveAssetDeliveryUrls(projectId!, [previewAssetId]).then(([url]) => {
      if (alive && url) setPreviewUrl(url);
    });
    return () => { alive = false; };
    // 仅挂载时补一次：previewAssetId 变化路径都自带新 URL
  }, []);

  const name = stored.name || node.title;
  const prompt = useMemo(() => buildCharacterPrompt({
    name, appearance: stored.appearance, personality: stored.personality, styling,
  }), [name, stored.appearance, stored.personality, styling]);

  const studioDraft = useCallback((): ComposerDraft => ({
    schemaVersion: "1",
    projectId: projectId!,
    nodeId: node.id,
    nodeKind: "image",
    modality: "image",
    operation: "generate",
    prompt,
    references: [],
    modelId,
    parameters: { image: { ratio, resolution: "1k", count: 1 } },
    clientRequestId: makeRequestId("studio"),
  }), [projectId, node.id, prompt, modelId, ratio]);

  // 参数/模型变更 → 防抖重报积分（quote 是权威预估；catalog creditCost 只做无报价兜底展示）
  useEffect(() => {
    if (!backendReady) return;
    const seq = ++quoteSeq.current;
    setQuoting(true);
    const timer = setTimeout(() => {
      void quoteComposer(studioDraft()).then((next) => {
        if (quoteSeq.current === seq) setQuote(next);
      }).catch(() => {
        if (quoteSeq.current === seq) setQuote(null);
      }).finally(() => {
        if (quoteSeq.current === seq) setQuoting(false);
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [studioDraft, backendReady]);

  const setSelection = useCallback((key: string, value: string) => {
    setStyling((prev) => {
      const next = { ...prev.selections };
      if (next[key] === value) delete next[key]; else next[key] = value;
      return { ...prev, selections: next };
    });
  }, []);

  const toggleMulti = useCallback((key: string, value: string) => {
    setStyling((prev) => {
      const current = prev.selections[key];
      const list = Array.isArray(current) ? current : current ? [current] : [];
      const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
      const selections = { ...prev.selections };
      if (next.length) selections[key] = next; else delete selections[key];
      return { ...prev, selections };
    });
  }, []);

  const setExtra = useCallback((extra: string) => setStyling((prev) => ({ ...prev, extra })), []);

  /** 生成设定图：quote → submit → 轮询 → assetIds → deliveryUrl。 */
  const generate = useCallback(async () => {
    if (!backendReady || generating) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const draft = studioDraft();
      const fresh = await quoteComposer(draft);
      setQuote(fresh);
      const submission = await submitComposer(fresh.quoteId, draft);
      const final = await awaitSubmission(submission.submissionId);
      if (final.status !== "succeeded") {
        throw new Error(final.error?.message || "生成失败");
      }
      const assetId = final.result?.assetIds?.[0];
      if (!assetId) throw new Error("生成完成但未返回资产");
      const [url] = await resolveAssetDeliveryUrls(projectId!, [assetId]);
      setPreviewAssetId(assetId);
      setPreviewUrl(url);
      setNotice("设定图已生成");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "生成失败，请稍后重试");
    } finally {
      setGenerating(false);
    }
  }, [backendReady, generating, studioDraft, projectId]);

  /** 保存：组装 profile 写回节点；勾选生成资产时创建/更新 character 资产。 */
  const save = useCallback(async (closeAfter: boolean): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    setError("");
    try {
      let characterAssetId = stored.characterAssetId;
      if (createAsset && backendReady) {
        const metadata = buildCharacterAssetMetadata({
          name, appearance: stored.appearance, personality: stored.personality,
          styling, prompt, previewAssetId, voice, nodeId: node.id,
        });
        if (characterAssetId) {
          await updateProjectAsset(projectId!, characterAssetId, {
            name, tags: ["character-studio"], metadata,
          });
        } else {
          const created = await createProjectAsset(projectId!, {
            type: "character", name, tags: ["character-studio"], metadata,
          });
          characterAssetId = created.assetId;
        }
      }
      const profile: CharacterProfile = {
        ...stored,
        styling,
        voice,
        voiceRef: voice ? voiceBindingLabel(voice) : stored.voiceRef,
        previewAssetId,
        previewUrl,
        characterAssetId,
      };
      onContentChange({ kind: "character", profile });
      setNotice(closeAfter ? "已保存并写入画布节点" : "已保存");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试");
      return false;
    } finally {
      setSaving(false);
    }
  }, [saving, createAsset, backendReady, stored, styling, voice, previewAssetId, previewUrl, prompt, name, projectId, node.id, onContentChange]);

  return {
    stored, styling, voice, setVoice, setSelection, toggleMulti, setExtra,
    previewUrl, previewAssetId,
    models, modelId, setModelId, ratio, setRatio,
    quote, quoting, generating, saving,
    createAsset, setCreateAsset,
    error, notice,
    backendReady, prompt,
    generate, save,
  };
}
