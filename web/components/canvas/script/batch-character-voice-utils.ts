import { api } from "@/lib/auth/auth-client";
import {
  buildCharacterAssetMetadata,
  CHARACTER_VOICE_PRESETS,
  DEFAULT_CHARACTER_STYLING,
  normalizeStyling,
  voiceBindingLabel,
} from "@/lib/zhiying/character-studio";
import { updateProjectAsset } from "@/lib/zhiying/library-asset-api";
import type { GuideRefsStatus } from "@/lib/zhiying/script-guide";
import type { CharacterVoiceBinding, ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";
import { hasBackendProject } from "@/components/canvas/character-studio/use-character-studio";

/** TTS 音名预设中文说明（值域严格对齐 CHARACTER_VOICE_PRESETS）。 */
export const VOICE_PRESET_LABELS: Record<string, string> = {
  alloy: "alloy · 中性平衡",
  echo: "echo · 沉稳男声",
  fable: "fable · 叙事英气",
  onyx: "onyx · 低沉磁性",
  nova: "nova · 明亮女声",
  shimmer: "shimmer · 温柔清亮",
};

export interface BatchVoiceCharacterItem {
  nodeId: string;
  name: string;
  previewUrl?: string;
  currentBinding?: CharacterVoiceBinding;
  defaultAuditionLine: string;
  characterAssetId?: string;
  node?: WorkflowNode;
}

/** 跨层角色音色绑定写回事件（同 script-quick-asset 通道模式）。 */
export const CHARACTER_VOICE_BIND_EVENT = "zhiying:character-voice-bind";

export interface CharacterVoiceBindDetail {
  bindings: Array<{
    nodeId: string;
    voice: CharacterVoiceBinding;
    voiceRef: string;
  }>;
}

/** 根据剧本引用资产与画布角色节点汇总可批量配音的角色列表（自动抓取各角色首句台词作试听文案）。 */
export function buildBatchVoiceCharacters(
  content: ScriptNodeContentV2,
  assets: GuideRefsStatus["requiredAssets"],
  characterNodes: WorkflowNode[],
  urlOf: (nodeId: string) => string | undefined,
  voiceOverrides: Record<string, CharacterVoiceBinding> = {},
): BatchVoiceCharacterItem[] {
  const firstLineByNode = new Map<string, string>();
  for (const scene of content.scenes) {
    for (const shot of scene.shots) {
      const line = shot.dialogue.trim();
      if (!line) continue;
      for (const refId of shot.characterRefs) {
        if (!firstLineByNode.has(refId)) firstLineByNode.set(refId, line);
      }
    }
  }

  const nodeById = new Map(characterNodes.map((n) => [n.id as string, n]));
  const seen = new Set<string>();
  const items: BatchVoiceCharacterItem[] = [];

  const pushCharacter = (nodeId: string, fallbackName: string) => {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    const node = nodeById.get(nodeId);
    const profile = node?.content?.kind === "character" ? node.content.profile : undefined;
    const name = profile?.name?.trim() || node?.title?.trim() || fallbackName;
    const currentBinding = voiceOverrides[nodeId] ?? profile?.voice;
    items.push({
      nodeId,
      name,
      previewUrl: urlOf(nodeId) ?? profile?.previewUrl,
      currentBinding,
      defaultAuditionLine: firstLineByNode.get(nodeId) ?? `你好，我是${name}，很高兴见到你。`,
      characterAssetId: profile?.characterAssetId,
      node,
    });
  };

  for (const asset of assets) {
    if (asset.kind === "character") pushCharacter(asset.nodeId, asset.label);
  }
  for (const node of characterNodes) {
    if (node.kind === "character") pushCharacter(node.id, node.title);
  }
  return items;
}

/** 为未绑定角色按序挑选不重复的默认音名预设。 */
export function defaultVoicePresetForIndex(index: number): string {
  return CHARACTER_VOICE_PRESETS[index % CHARACTER_VOICE_PRESETS.length];
}

/** 复用现有 /api/v1/audio/tts 生成单条角色试听样本（data URL）。 */
export async function synthesizeCharacterAudition(input: {
  text: string;
  voice: string;
  modelId?: string;
}): Promise<string> {
  const res = await api<{ audioBase64?: string; format?: string }>("/api/v1/audio/tts", {
    method: "POST",
    body: {
      text: input.text.trim(),
      voice: input.voice,
      model: input.modelId || undefined,
    },
  });
  if (!res.audioBase64) throw new Error("语音合成结果为空");
  return `data:audio/${res.format || "mpeg"};base64,${res.audioBase64}`;
}

/** 持久化角色声线绑定：派发画布写回事件 + 若已绑定项目角色资产则同步 PATCH 后端资产 metadata。 */
export async function persistCharacterVoiceBindings(args: {
  projectId?: string;
  characters: readonly BatchVoiceCharacterItem[];
  bindings: Record<string, CharacterVoiceBinding>;
}): Promise<{ appliedCount: number; syncedAssets: number; failedAssets: number }> {
  const entries = Object.entries(args.bindings);
  if (!entries.length) return { appliedCount: 0, syncedAssets: 0, failedAssets: 0 };

  const charById = new Map(args.characters.map((c) => [c.nodeId, c]));
  const detail: CharacterVoiceBindDetail = {
    bindings: entries.map(([nodeId, voice]) => ({
      nodeId,
      voice,
      voiceRef: voiceBindingLabel(voice),
    })),
  };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<CharacterVoiceBindDetail>(CHARACTER_VOICE_BIND_EVENT, { detail }));
  }

  let syncedAssets = 0;
  let failedAssets = 0;
  if (hasBackendProject(args.projectId)) {
    const results = await Promise.allSettled(
      entries.map(async ([nodeId, voice]) => {
        const item = charById.get(nodeId);
        if (!item?.characterAssetId) return false;
        const profile = item.node?.content?.kind === "character" ? item.node.content.profile : undefined;
        const metadata = buildCharacterAssetMetadata({
          name: item.name,
          appearance: profile?.appearance ?? "",
          personality: profile?.personality ?? "",
          styling: profile?.styling ? normalizeStyling(profile.styling) : DEFAULT_CHARACTER_STYLING,
          prompt: "",
          previewAssetId: profile?.previewAssetId,
          voice,
          nodeId,
        });
        await updateProjectAsset(args.projectId!, item.characterAssetId, {
          name: item.name,
          tags: ["character-studio"],
          metadata,
        });
        return true;
      }),
    );
    for (const r of results) {
      if (r.status === "fulfilled" && r.value) syncedAssets += 1;
      else if (r.status === "rejected") failedAssets += 1;
    }
  }

  return { appliedCount: entries.length, syncedAssets, failedAssets };
}
