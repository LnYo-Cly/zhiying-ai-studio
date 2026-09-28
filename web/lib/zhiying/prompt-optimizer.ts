/**
 * 提示词优化器纯函数层（BeefTV prompt-optimizer 语义参照）：
 * 5 种优化方式、参考素材类型相容过滤、请求体组装。
 * 网络与结构化解析在服务端（POST /api/v1/composer/optimize），
 * 本模块只做无副作用的请求形状约束，保证双入口行为一致。
 */

export type OptimizeMode = "expand" | "refine" | "style" | "model-adapt" | "reference";
export type OptimizeGenerationMode = "image" | "video" | "audio" | "text";

export interface OptimizeModeSpec {
  id: OptimizeMode;
  label: string;
  hint: string;
  /** 需要已连接参考素材才可用。 */
  needsReferences?: boolean;
}

export const OPTIMIZE_MODES: readonly OptimizeModeSpec[] = [
  { id: "expand", label: "扩展想法", hint: "把模糊点子扩成完整画面描述" },
  { id: "refine", label: "精修提示词", hint: "保留原意，改成更具体的写法" },
  { id: "style", label: "强化风格", hint: "补景别、光线、氛围与画面风格" },
  { id: "model-adapt", label: "适配模型", hint: "按目标生成模型的习惯重写" },
  { id: "reference", label: "结合参考", hint: "把已连接素材写进提示词", needsReferences: true },
];

export interface OptimizeReferenceInput {
  kind: string;
  title: string;
  slot?: string;
  ordinal?: number;
}

export interface OptimizeRequestBody {
  prompt: string;
  mode: OptimizeMode;
  targetModel?: string;
  generationMode?: OptimizeGenerationMode;
  optimizeModelId?: string;
  references?: OptimizeReferenceInput[];
}

export interface OptimizeResult {
  optimizedPrompt: string;
  negativePrompt: string;
  changes: string[];
  assumptions: string[];
  variants: string[];
  modelId: string;
}

const MAX_REFERENCES = 8;

/**
 * 参考素材与目标生成类型的相容映射：只提交类型相符的内容。
 * image ← 图片/文本；video ← 视频/图片/文本；audio ← 音频/文本；text ← 文本。
 */
const COMPATIBLE_KINDS: Record<OptimizeGenerationMode, readonly string[]> = {
  image: ["image", "text"],
  video: ["video", "image", "text"],
  audio: ["audio", "text"],
  text: ["text"],
};

export function compatibleReferences<T extends { kind: string }>(
  references: readonly T[],
  generationMode: OptimizeGenerationMode,
): T[] {
  const allowed = COMPATIBLE_KINDS[generationMode] ?? COMPATIBLE_KINDS.image;
  return references.filter((reference) => allowed.includes(reference.kind)).slice(0, MAX_REFERENCES);
}

/** 打开浮层时的默认方式：无提示词先扩想法，有提示词先精修。 */
export function defaultOptimizeMode(prompt: string): OptimizeMode {
  if (prompt.trim().length === 0) return "expand";
  return "refine";
}

/** 组装请求体；返回 null 表示不满足提交条件（空 prompt / reference 模式无参考）。 */
export function buildOptimizeBody(args: {
  prompt: string;
  mode: OptimizeMode;
  generationMode: OptimizeGenerationMode;
  targetModel?: string;
  optimizeModelId?: string;
  references?: readonly OptimizeReferenceInput[];
}): OptimizeRequestBody | null {
  const prompt = args.prompt.trim();
  if (!prompt) return null;
  const references = compatibleReferences(
    (args.references ?? []).filter((reference) => reference.title?.trim()),
    args.generationMode,
  );
  if (args.mode === "reference" && references.length === 0) return null;
  return {
    prompt,
    mode: args.mode,
    generationMode: args.generationMode,
    targetModel: args.targetModel || undefined,
    optimizeModelId: args.optimizeModelId || undefined,
    references: references.length ? references.map((reference) => ({
      kind: reference.kind,
      title: reference.title,
      slot: reference.slot,
      ordinal: reference.ordinal,
    })) : undefined,
  };
}
