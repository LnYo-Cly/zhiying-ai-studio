export const WORLD_BOOK_SCHEMA_VERSION = 1 as const;
export const WORLD_BOOK_STORAGE_KEY = "zhiying:workspace:worldbook:v1";

import { storageScope } from "./local-storage-scope";

function worldbookStorageKey(projectId: string) {
  return `${WORLD_BOOK_STORAGE_KEY}:${storageScope()}:${projectId}`;
}

export type WorldbookEntryKind = "character" | "scene" | "relationship" | "rule" | "timeline";

export interface WorldbookEntry {
  id: string;
  kind: WorldbookEntryKind;
  title: string;
  summary: string;
  details: string;
  tags: string[];
  hard: boolean;
  updatedAt: string;
}

export interface WorldbookDocument {
  schemaVersion: typeof WORLD_BOOK_SCHEMA_VERSION;
  projectId: string;
  tone: string;
  style: string;
  hardRules: string[];
  entries: WorldbookEntry[];
  updatedAt: string;
}

export const worldbookEntryKinds: ReadonlyArray<{ kind: WorldbookEntryKind; label: string }> = [
  { kind: "character", label: "角色" },
  { kind: "scene", label: "场景" },
  { kind: "relationship", label: "关系" },
  { kind: "rule", label: "规则" },
  { kind: "timeline", label: "时间线" },
];

const initialUpdatedAt = "2026-07-13T00:00:00.000Z";

/**
 * W3 demo 止血：无启动提示的空白项目不再静默获得「林澈侦探」世界观——
 * tone/style 置空（下游 node-detail-drawer 仅注入非空值），hardRules 只留通用一致性规则，
 * demo 条目前缀「示例：」且不置 hard（hard 条目会经 collectHardConstraints 注入生成）。
 */
export function createDefaultWorldbook(projectId: string): WorldbookDocument {
  return {
    schemaVersion: WORLD_BOOK_SCHEMA_VERSION,
    projectId,
    tone: "",
    style: "",
    hardRules: ["保持人物脸型、发型和关键服饰稳定。"],
    entries: [
      { id: "world_character_linch", kind: "character", title: "示例：林澈", summary: "冷静的年轻调查员。", details: "黑色短发、偏瘦高、黑色短夹克；谨慎、观察力强。", tags: ["主角", "一致性"], hard: false, updatedAt: initialUpdatedAt },
      { id: "world_scene_rooftop", kind: "scene", title: "示例：雨夜天台", summary: "旧城区写字楼天台。", details: "蓝紫霓虹背光，地面积水反射，护栏在画面右侧。", tags: ["地点", "雨夜"], hard: false, updatedAt: initialUpdatedAt },
    ],
    updatedAt: initialUpdatedAt,
  };
}

export function loadWorldbook(storage: Pick<Storage, "getItem" | "setItem">, fallback: WorldbookDocument) {
  try {
    const parsed = parseWorldbook(storage.getItem(worldbookStorageKey(fallback.projectId)));
    return parsed?.projectId === fallback.projectId ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function saveWorldbook(storage: Pick<Storage, "getItem" | "setItem">, document: WorldbookDocument) {
  storage.setItem(worldbookStorageKey(document.projectId), serializeWorldbook({ ...document, updatedAt: new Date().toISOString() }));
}

export function serializeWorldbook(document: WorldbookDocument) {
  return JSON.stringify(document, null, 2);
}

export function parseWorldbook(raw: string | null): WorldbookDocument | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (record.schemaVersion !== WORLD_BOOK_SCHEMA_VERSION || typeof record.projectId !== "string" || !Array.isArray(record.entries)) return null;
    return value as WorldbookDocument;
  } catch {
    return null;
  }
}

export function filterWorldbookEntries(document: WorldbookDocument, kind: WorldbookEntryKind | "all", query: string) {
  const normalized = query.trim().toLowerCase();
  return document.entries.filter((entry) => (kind === "all" || entry.kind === kind) && (!normalized || `${entry.title} ${entry.summary} ${entry.details} ${entry.tags.join(" ")}`.toLowerCase().includes(normalized)));
}

export function worldbookReferenceToken(entry: WorldbookEntry) {
  return `@${entry.title}`;
}

/**
 * W1 硬设定轻量接线：hardRules + hard=true 条目拼一句，供生成提示词注入。
 * 集成注记：消费点在 components/canvas/node-detail-drawer.tsx 的 worldbookStyle 拼接处一行接入——
 * `const worldbookStyle = [worldbook?.style, worldbook?.tone, worldbook ? collectHardConstraints(worldbook) : ""].filter(Boolean).join("；") || undefined;`
 */
export function collectHardConstraints(document: WorldbookDocument): string {
  const hardEntries = document.entries.filter((entry) => entry.hard).map((entry) => `${entry.title}：${entry.details || entry.summary}`);
  return [...document.hardRules, ...hardEntries].filter(Boolean).join("；");
}

export function buildWorldbookContext(document: WorldbookDocument, references: string[]) {
  const explicit = new Set(references);
  const hard = [`基调：${document.tone}`, `画风：${document.style}`, ...document.hardRules];
  const selected = document.entries.filter((entry) => entry.hard || explicit.has(entry.id) || explicit.has(worldbookReferenceToken(entry)));
  return [...hard, ...selected.map((entry) => `${entry.title}：${entry.summary} ${entry.details}`)].join("\n");
}

export function createWorldbookEntry(kind: WorldbookEntryKind, now = new Date().toISOString()): WorldbookEntry {
  return { id: `world_${kind}_${Date.now()}`, kind, title: "未命名条目", summary: "补充一行摘要", details: "", tags: [], hard: kind === "rule", updatedAt: now };
}

/** Rule/template worldbook from launch prompt — replaces fixed demo cast. */
export function createWorldbookFromPrompt(
  prompt: string,
  projectId: string,
  options: { ratio?: string; model?: string; now?: string } = {},
): WorldbookDocument {
  const cleaned = prompt.replace(/\s+/gu, " ").trim();
  if (!cleaned) {
    return createDefaultWorldbook(projectId);
  }

  const now = options.now ?? "2026-07-26T00:00:00.000Z";
  const ratio = options.ratio ?? "9:16";
  const model = options.model ?? "auto";
  const short = cleaned.length <= 24 ? cleaned : `${cleaned.slice(0, 24)}…`;
  const orientation = ratio === "16:9" ? "横屏" : ratio === "1:1" ? "方屏" : "竖屏";

  return {
    schemaVersion: WORLD_BOOK_SCHEMA_VERSION,
    projectId,
    tone: `围绕「${short}」展开，情绪通过动作、对白停顿和光线表达。`,
    style: `${orientation}短剧/漫剧质感，镜头运动克制，优先保持人物与场景一致。`,
    hardRules: [
      "保持人物脸型、发型和关键服饰在多镜之间稳定。",
      "首帧与尾帧的空间方位、主光源方向不要无故翻转。",
      `生成时尊重启动参数：模型 ${model} · 画幅 ${ratio}。`,
    ],
    entries: [
      {
        id: `world_character_${hashToken(cleaned)}`,
        kind: "character",
        title: "主角",
        summary: clipText(`开场提示中的核心人物：${cleaned}`, 42),
        details: `从首页提示自动抽出的角色锚点，可改名/补三视图。原始提示：${cleaned}`,
        tags: ["主角", "开场", "一致性"],
        hard: true,
        updatedAt: now,
      },
      {
        id: `world_scene_${hashToken(cleaned)}`,
        kind: "scene",
        title: "主场景",
        summary: clipText(`开场提示中的主场景：${cleaned}`, 42),
        details: `从首页提示自动抽出的场景锚点，可补光线与空间规则。原始提示：${cleaned}`,
        tags: ["地点", "开场"],
        hard: false,
        updatedAt: now,
      },
      {
        id: `world_rule_${hashToken(cleaned)}`,
        kind: "rule",
        title: "视觉基调",
        summary: `${orientation}构图，保留人物轮廓光与场景主光源。`,
        details: "人物脸部不能完全陷入黑影；服饰主色在相邻镜头保持可识别。",
        tags: ["生成约束", "开场"],
        hard: true,
        updatedAt: now,
      },
      {
        id: `world_timeline_${hashToken(cleaned)}`,
        kind: "timeline",
        title: "开场节拍",
        summary: clipText(cleaned, 42),
        details: `节拍：建立人物与场景 → 推进冲突/动作 → 收束到尾帧。提示原文：${cleaned}`,
        tags: ["镜头顺序", "开场"],
        hard: false,
        updatedAt: now,
      },
    ],
    updatedAt: now,
  };
}

function clipText(value: string, max: number): string {
  const cleaned = value.replace(/\s+/gu, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, Math.max(0, max - 1))}…`;
}

function hashToken(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}