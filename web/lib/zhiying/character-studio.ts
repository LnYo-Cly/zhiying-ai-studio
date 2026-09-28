/**
 * 造型工作室领域模型（唯一组装处）：
 * - CHARACTER_STUDIO_SECTIONS：左侧导航与右侧参数项的唯一声明；
 * - buildCharacterPrompt：参数 → 生成 prompt 的唯一映射；
 * - buildCharacterAssetMetadata：角色资产 metadata 的唯一映射（对齐 library-asset-api 的
 *   CharacterCard 反序列化字段，角色资产可被资产库照常读懂）。
 *
 * 降级说明：现有图像模型目录没有 face-detail 级原生参数面（模型 composerCapabilities.parameterSchema
 * 不暴露脸部字段），造型参数全部经 prompt 拼接进 image 草稿；后续若出现原生参数通道，
 * 收敛在本文件改为结构化字段，不散落到组件。
 */
import type { CharacterStyling, CharacterVoiceBinding } from "@/lib/zhiying/workflow-types";
import type { VoicePointer } from "@/lib/zhiying/asset-model";

/** 左侧导航五区。voice 区是音色绑定面板（无 prompt 字段）。 */
export type CharacterStudioSectionId = "face" | "features" | "body" | "costume" | "voice";

export interface StylingOption {
  value: string;
  label: string;
  /** prompt 短语（缺省取 label）。 */
  prompt?: string;
}

export interface StylingField {
  key: string;
  label: string;
  /** multi = 开关组（多选 toggles）；否则单选 chips。 */
  multi?: boolean;
  options: StylingOption[];
}

export interface StylingSection {
  id: Exclude<CharacterStudioSectionId, "voice">;
  label: string;
  fields: StylingField[];
}

export const CHARACTER_STUDIO_NAV: { id: CharacterStudioSectionId; label: string }[] = [
  { id: "face", label: "脸部精修" },
  { id: "features", label: "脸部&身体特征" },
  { id: "body", label: "身材塑形" },
  { id: "costume", label: "服装造型" },
  { id: "voice", label: "音色音调" },
];

/** 参数 → prompt 的全部词表（修改词表=修改 prompt，勿在组件里另写短语）。 */
export const CHARACTER_STUDIO_SECTIONS: StylingSection[] = [
  {
    id: "face",
    label: "脸部精修",
    fields: [
      {
        key: "face_shape", label: "脸型",
        options: [
          { value: "oval", label: "鹅蛋脸" },
          { value: "melon", label: "瓜子脸" },
          { value: "round", label: "圆脸" },
          { value: "square", label: "方脸" },
          { value: "long", label: "长脸" },
        ],
      },
      {
        key: "brow", label: "眉形",
        options: [
          { value: "willow", label: "柳叶眉" },
          { value: "straight", label: "平眉" },
          { value: "sword", label: "剑眉" },
          { value: "moon", label: "弯月眉" },
        ],
      },
      {
        key: "eyes", label: "眼型",
        options: [
          { value: "almond", label: "杏眼" },
          { value: "phoenix", label: "丹凤眼" },
          { value: "peach", label: "桃花眼" },
          { value: "round", label: "圆眼" },
        ],
      },
      {
        key: "nose", label: "鼻型",
        options: [
          { value: "high", label: "高挺鼻梁" },
          { value: "delicate", label: "精致鼻型" },
          { value: "small", label: "小巧鼻子" },
        ],
      },
      {
        key: "lips", label: "唇形",
        options: [
          { value: "thin", label: "薄唇" },
          { value: "full", label: "饱满唇" },
          { value: "smile", label: "微笑唇" },
        ],
      },
      {
        key: "skin", label: "肤色",
        options: [
          { value: "porcelain", label: "白皙皮肤" },
          { value: "natural", label: "自然肤色" },
          { value: "wheat", label: "小麦色皮肤" },
          { value: "tan", label: "健康深色皮肤" },
        ],
      },
      {
        key: "makeup", label: "妆容",
        options: [
          { value: "bare", label: "素颜" },
          { value: "light", label: "淡妆" },
          { value: "bold", label: "浓妆" },
          { value: "stage", label: "舞台妆" },
        ],
      },
      {
        key: "face_details", label: "精修特征", multi: true,
        options: [
          { value: "beauty_mark", label: "美人痣" },
          { value: "tear_mole", label: "泪痣" },
          { value: "dimples", label: "酒窝" },
          { value: "freckles", label: "雀斑" },
          { value: "scar", label: "疤痕" },
        ],
      },
    ],
  },
  {
    id: "features",
    label: "脸部&身体特征",
    fields: [
      {
        key: "hairstyle", label: "发型",
        options: [
          { value: "long_straight", label: "黑长直" },
          { value: "wavy", label: "大波浪" },
          { value: "short", label: "短发" },
          { value: "ponytail", label: "马尾" },
          { value: "bun", label: "丸子头" },
          { value: "braid", label: "编发" },
        ],
      },
      {
        key: "hair_color", label: "发色",
        options: [
          { value: "black", label: "黑发" },
          { value: "brown", label: "栗棕发" },
          { value: "red", label: "酒红发" },
          { value: "silver", label: "银灰发" },
          { value: "blonde", label: "金发" },
        ],
      },
      {
        key: "age", label: "年龄感",
        options: [
          { value: "teen", label: "少年感" },
          { value: "youth", label: "青年" },
          { value: "mature", label: "成熟" },
        ],
      },
      {
        key: "expression", label: "表情",
        options: [
          { value: "gentle", label: "温柔" },
          { value: "cold", label: "冷峻" },
          { value: "cheerful", label: "明朗" },
          { value: "calm", label: "沉静" },
        ],
      },
      {
        key: "accessories", label: "配饰特征", multi: true,
        options: [
          { value: "glasses", label: "眼镜" },
          { value: "earrings", label: "耳环" },
          { value: "hairpin", label: "发簪" },
          { value: "choker", label: "项圈" },
        ],
      },
    ],
  },
  {
    id: "body",
    label: "身材塑形",
    fields: [
      {
        key: "build", label: "体型",
        options: [
          { value: "slim", label: "纤细" },
          { value: "fit", label: "匀称健美" },
          { value: "curvy", label: "丰满" },
          { value: "statuesque", label: "高挑修长" },
        ],
      },
      {
        key: "height", label: "身高感",
        options: [
          { value: "petite", label: "娇小" },
          { value: "standard", label: "标准" },
          { value: "tall", label: "高挑" },
        ],
      },
      {
        key: "posture", label: "体态",
        options: [
          { value: "upright", label: "挺拔" },
          { value: "relaxed", label: "放松" },
          { value: "elegant", label: "优雅" },
        ],
      },
    ],
  },
  {
    id: "costume",
    label: "服装造型",
    fields: [
      {
        key: "outfit", label: "服装",
        options: [
          { value: "casual", label: "现代休闲装" },
          { value: "hanfu", label: "古风汉服" },
          { value: "office", label: "职场正装" },
          { value: "stage", label: "舞台礼服" },
          { value: "school", label: "校服" },
          { value: "street", label: "街头潮流装" },
        ],
      },
      {
        key: "color", label: "主色调",
        options: [
          { value: "white", label: "白色系" },
          { value: "black", label: "黑色系" },
          { value: "red", label: "红色系" },
          { value: "blue", label: "蓝色系" },
          { value: "warm", label: "暖色系" },
          { value: "cool", label: "冷色系" },
        ],
      },
      {
        key: "material", label: "材质",
        options: [
          { value: "cotton", label: "棉麻" },
          { value: "silk", label: "丝绸" },
          { value: "leather", label: "皮质" },
          { value: "yarn", label: "纱质" },
          { value: "denim", label: "牛仔" },
        ],
      },
      {
        key: "costume_acc", label: "服饰配件", multi: true,
        options: [
          { value: "necklace", label: "项链" },
          { value: "hat", label: "帽子" },
          { value: "scarf", label: "围巾" },
          { value: "belt", label: "腰带" },
          { value: "gloves", label: "手套" },
        ],
      },
    ],
  },
];

export const DEFAULT_CHARACTER_STYLING: CharacterStyling = { selections: {}, extra: "" };

/**
 * TTS 音名预设：与 /api/v1/audio/tts 的 OpenAI 兼容音名词表一致
 * （audio-panel 的既有词汇面；后端无音色列表接口，此为执行面真实可传的 voice 值域）。
 */
export const CHARACTER_VOICE_PRESETS = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"] as const;

/** 宽松读旧数据：metadata/profile.styling 缺字段/错型时回落默认。 */
export function normalizeStyling(raw: unknown): CharacterStyling {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_CHARACTER_STYLING };
  const source = raw as { selections?: unknown; extra?: unknown };
  const selections: Record<string, string | string[]> = {};
  if (source.selections && typeof source.selections === "object") {
    for (const [key, value] of Object.entries(source.selections as Record<string, unknown>)) {
      if (typeof value === "string" && value) selections[key] = value;
      else if (Array.isArray(value)) {
        const list = value.filter((item): item is string => typeof item === "string" && Boolean(item));
        if (list.length) selections[key] = list;
      }
    }
  }
  return { selections, extra: typeof source.extra === "string" ? source.extra : "" };
}

const ALL_FIELDS = CHARACTER_STUDIO_SECTIONS.flatMap((section) => section.fields);
const OPTION_PROMPT = new Map(ALL_FIELDS.flatMap((field) => field.options.map((option) => [option.value, option.prompt ?? option.label] as const)));

/** fieldKey → 选中的 prompt 短语序列（按声明顺序，multi 保序）。 */
function selectedPhrases(field: StylingField, styling: CharacterStyling): string[] {
  const raw = styling.selections[field.key];
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const known = new Set(field.options.map((option) => option.value));
  return values.filter((value) => known.has(value)).map((value) => OPTION_PROMPT.get(value) ?? value);
}

/** 参数 → prompt 短语段（脸部→特征→身材→服装→自由文本，声明序）。 */
export function stylingPromptClauses(styling: CharacterStyling): string[] {
  const clauses = CHARACTER_STUDIO_SECTIONS.flatMap((section) =>
    section.fields.flatMap((field) => selectedPhrases(field, styling)));
  const extra = styling.extra.trim();
  return extra ? [...clauses, extra] : clauses;
}

/**
 * 造型参数 → image 草稿 prompt（唯一实现）。
 * 组装序：角色设定图前缀 → 名字 → 性格 → 既有外貌 → 参数短语 → 自由文本 → 制式尾句。
 */
export function buildCharacterPrompt(input: {
  name?: string;
  appearance?: string;
  personality?: string;
  styling: CharacterStyling;
}): string {
  const parts: string[] = [`角色设定图：${input.name?.trim() || "角色"}`];
  const personality = input.personality?.trim();
  if (personality) parts.push(`性格气质：${personality}`);
  const appearance = input.appearance?.trim();
  if (appearance) parts.push(`外貌基础：${appearance}`);
  const clauses = stylingPromptClauses(input.styling);
  if (clauses.length) parts.push(clauses.join("，"));
  parts.push("角色立绘设定图，精致五官细节，纯色简洁背景，影视级角色设计");
  return parts.join("。");
}

/** 资产 metadata.voice：对齐 CharacterCard.voice（VoicePointer）反序列化形态。 */
export function voicePointerOf(binding?: CharacterVoiceBinding): VoicePointer | undefined {
  if (!binding) return undefined;
  const voiceId = binding.voice || binding.referenceAssetId;
  if (!voiceId) return undefined;
  return { provider: "custom", voiceId, notes: binding.modelId };
}

/** voiceRef 展示文案（绑定 → 一行可读摘要）。 */
export function voiceBindingLabel(binding?: CharacterVoiceBinding): string {
  if (!binding) return "";
  const parts: string[] = [];
  if (binding.modelId) parts.push(binding.modelId);
  if (binding.voice) parts.push(binding.voice);
  if (binding.referenceAssetId) parts.push("克隆参考音频");
  return parts.join(" · ");
}

/**
 * 角色资产 metadata（createProjectAsset type="character" 的 metadata）：
 * 顶层字段对齐 library-asset-api 的 toCharacter 反序列化，另有 styling/prompt/
 * voiceBinding/previewAssetId 供造型工作室再编辑回读。
 */
export function buildCharacterAssetMetadata(input: {
  name: string;
  appearance: string;
  personality: string;
  styling: CharacterStyling;
  prompt: string;
  previewAssetId?: string;
  voice?: CharacterVoiceBinding;
  nodeId?: string;
}): Record<string, unknown> {
  return {
    name: input.name,
    oneLine: input.personality,
    visualIdentity: stylingPromptClauses(input.styling).join("，") || input.appearance,
    personality: input.personality,
    relationships: [],
    referenceImageIds: input.previewAssetId
      ? { front: `ref_${input.previewAssetId}` }
      : undefined,
    costumeVariants: [],
    activeCostumeId: "",
    voice: voicePointerOf(input.voice),
    injectionNotes: input.prompt,
    source: "character-studio",
    styling: input.styling,
    prompt: input.prompt,
    previewAssetId: input.previewAssetId,
    voiceBinding: input.voice,
    nodeId: input.nodeId,
  };
}
