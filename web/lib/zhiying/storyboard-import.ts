/**
 * 分镜保真导入纯解析器（零依赖）：
 * 支持 JSON（数组 / { shots } / { scenes }）、CSV、TSV、Markdown 表格；
 * 识别中英文常见列名并尽量保留全部 StoryboardShot 字段，输出 { shots, warnings, format }。
 */

import { matchCastToNodes, newSceneId, newShotId, renumberShots } from "./script-storyboard";
import type {
  CameraAngle,
  CameraMove,
  SceneSection,
  ScriptNodeContentV2,
  ShotSize,
  StoryboardShot,
} from "./workflow-types";

export type StoryboardImportFormat = "json" | "csv" | "tsv" | "markdown" | "unknown";

export interface ImportedStoryboardShot extends StoryboardShot {
  /** 源数据里的场次标题（导入合并时按场分组，最终不污染 StoryboardShot 落库结构）。 */
  sceneHeading?: string;
}

export interface StoryboardImportWarning {
  /** 1-based 行号/条目序号（0 表示整份文件级提示）。 */
  row: number;
  message: string;
}

export interface StoryboardImportResult {
  shots: ImportedStoryboardShot[];
  warnings: StoryboardImportWarning[];
  format: StoryboardImportFormat;
}

type CanonicalField =
  | "sceneHeading"
  | "number"
  | "shotSize"
  | "cameraAngle"
  | "cameraMove"
  | "visual"
  | "promptOverride"
  | "dialogue"
  | "sfx"
  | "castNames"
  | "characterRefs"
  | "durationSeconds"
  | "focalLength"
  | "lighting"
  | "performance"
  | "continuityFromPrev";

const HEADER_ALIASES: Record<CanonicalField, readonly string[]> = {
  sceneHeading: ["scene", "sceneheading", "heading", "location", "场次", "场景", "场", "场号", "场景头"],
  number: ["shotno", "shotnumber", "number", "no", "id", "index", "#", "镜号", "镜头号", "镜头编号", "序号", "分镜号"],
  shotSize: ["shotsize", "shottype", "size", "framing", "scale", "景别", "镜头景别", "画面景别"],
  cameraAngle: ["cameraangle", "angle", "viewangle", "机位", "机位角度", "角度", "拍摄角度", "视角"],
  cameraMove: ["cameramove", "cameramovement", "movement", "move", "motion", "运镜", "运镜方式", "镜头运动", "推拉摇移"],
  visual: ["visual", "visualprompt", "description", "desc", "action", "content", "frame", "shot", "画面", "画面描述", "画面内容", "分镜描述", "镜头内容", "分镜内容"],
  promptOverride: ["promptoverride", "prompt", "imageprompt", "videoprompt", "ai提示词", "提示词", "图像提示词", "生成提示词", "分镜提示词", "绘画提示词"],
  dialogue: ["dialogue", "dialog", "lines", "line", "speech", "narration", "voiceover", "台词", "对白", "旁白", "配音", "人物台词"],
  sfx: ["sfx", "sound", "soundeffect", "soundeffects", "audio", "音效", "环境音", "声音"],
  castNames: ["castnames", "cast", "characters", "character", "roles", "actor", "actors", "角色", "出场角色", "人物", "登场角色"],
  characterRefs: ["characterrefs", "charrefs"],
  durationSeconds: ["durationseconds", "duration", "seconds", "sec", "time", "length", "时长", "时长秒", "秒数", "时间"],
  focalLength: ["focallength", "focal", "lens", "焦距", "镜头焦距"],
  lighting: ["lighting", "light", "atmosphere", "光线", "灯光", "光影", "光线氛围"],
  performance: ["performance", "acting", "emotion", "mood", "表演", "情绪", "表演指导", "人物状态"],
  continuityFromPrev: ["continuityfromprev", "continuity", "transition", "衔接", "转场", "转场方式"],
};

const HEADER_MAP = new Map<string, CanonicalField>();
for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<[CanonicalField, readonly string[]]>) {
  for (const alias of aliases) HEADER_MAP.set(normalizeHeader(alias), field);
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\ufeff/u, "")
    .replace(/[\s_\-./()（）[\]【】:：]+/gu, "");
}

const FALLBACK_HEADER_RULES: Array<[RegExp, CanonicalField]> = [
  [/visual.*prompt/u, "visual"],
  [/提示词|prompt/u, "promptOverride"],
  [/画面|visual/u, "visual"],
  [/景别/u, "shotSize"],
  [/运镜/u, "cameraMove"],
  [/机位|角度/u, "cameraAngle"],
  [/台词|对白|旁白/u, "dialogue"],
  [/音效/u, "sfx"],
  [/角色|人物/u, "castNames"],
  [/时长|秒/u, "durationSeconds"],
  [/焦距/u, "focalLength"],
  [/光线|光影/u, "lighting"],
  [/表演|情绪/u, "performance"],
  [/转场|衔接/u, "continuityFromPrev"],
  [/场次|场景/u, "sceneHeading"],
  [/镜号|序号/u, "number"],
];

function resolveField(header: string): CanonicalField | undefined {
  const key = normalizeHeader(header);
  if (!key) return undefined;
  const exact = HEADER_MAP.get(key);
  if (exact) return exact;
  return FALLBACK_HEADER_RULES.find(([re]) => re.test(key))?.[1];
}

function matchEnum<T extends string>(raw: unknown, valid: ReadonlySet<T>, rules: Array<[RegExp, T]>, fallback: T, upper?: boolean): { value: T; matched: boolean } {
  if (typeof raw !== "string" || !raw.trim()) return { value: fallback, matched: false };
  const text = raw.trim();
  const key = (upper ? text.toUpperCase() : text.toLowerCase().replace(/[\s_]+/gu, "-")) as T;
  if (valid.has(key)) return { value: key, matched: true };
  const hit = rules.find(([re]) => re.test(text));
  return hit ? { value: hit[1], matched: true } : { value: fallback, matched: false };
}

const VALID_SHOT_SIZES = new Set<ShotSize>(["ECU", "CU", "MCU", "MS", "WS", "EWS"]);
const VALID_CAMERA_ANGLES = new Set<CameraAngle>(["eye", "low", "high", "dutch", "overhead"]);
const VALID_CAMERA_MOVES = new Set<CameraMove>(["static", "pan", "tilt", "dolly-in", "dolly-out", "tracking", "crane", "handheld", "orbit"]);

const SHOT_SIZE_RULES: Array<[RegExp, ShotSize]> = [
  [/大特|极特|extreme\s*close/iu, "ECU"],
  [/中近|近景|medium\s*close/iu, "MCU"],
  [/特写|close/iu, "CU"],
  [/大远|远景|extreme\s*wide|long\s*shot/iu, "EWS"],
  [/全景|wide|full\s*shot/iu, "WS"],
  [/中景|medium/iu, "MS"],
];
const CAMERA_ANGLE_RULES: Array<[RegExp, CameraAngle]> = [
  [/仰|low/iu, "low"],
  [/顶|鸟瞰|overhead|top/iu, "overhead"],
  [/俯|high/iu, "high"],
  [/斜|荷兰|dutch|cant/iu, "dutch"],
  [/平|eye/iu, "eye"],
];
const CAMERA_MOVE_RULES: Array<[RegExp, CameraMove]> = [
  [/推|push|dolly[-_\s]*in|zoom[-_\s]*in/iu, "dolly-in"],
  [/拉|pull|dolly[-_\s]*out|zoom[-_\s]*out/iu, "dolly-out"],
  [/纵摇|上摇|下摇|tilt/iu, "tilt"],
  [/横摇|摇|甩|pan/iu, "pan"],
  [/跟|移|track|follow/iu, "tracking"],
  [/升|降|摇臂|crane|jib/iu, "crane"],
  [/手持|hand/iu, "handheld"],
  [/环|旋|orbit|arc/iu, "orbit"],
  [/固定|静止|锁|static|lock/iu, "static"],
];

const parseShotSize = (raw: unknown) => matchEnum(raw, VALID_SHOT_SIZES, SHOT_SIZE_RULES, "MS", true);
const parseCameraAngle = (raw: unknown) => matchEnum(raw, VALID_CAMERA_ANGLES, CAMERA_ANGLE_RULES, "eye");
const parseCameraMove = (raw: unknown) => matchEnum(raw, VALID_CAMERA_MOVES, CAMERA_MOVE_RULES, "static");

function parseContinuity(raw: unknown): StoryboardShot["continuityFromPrev"] | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const text = raw.trim();
  const lower = text.toLowerCase();
  if (lower === "match-cut" || text.includes("匹配") || text.includes("动作衔接")) return "match-cut";
  if (lower === "dissolve" || text.includes("叠化") || text.includes("淡")) return "dissolve";
  if (lower === "cut" || text.includes("切")) return "cut";
  return undefined;
}

function parsePositiveNumber(raw: unknown): number | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : undefined;
  if (typeof raw !== "string") return undefined;
  const m = raw.trim().match(/(\d+(?:\.\d+)?)/u);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item ?? "").trim().replace(/^@/u, ""))
      .filter(Boolean);
  }
  if (typeof raw !== "string") return [];
  return raw
    .split(/[,，、;；/]+/u)
    .map((item) => item.trim().replace(/^@/u, ""))
    .filter(Boolean);
}

function asTrimmedText(raw: unknown): string {
  if (raw == null) return "";
  return String(raw).trim();
}

function buildShotFromRecord(
  record: Partial<Record<CanonicalField, unknown>>,
  rowNumber: number,
  fallbackIndex: number,
  warnings: StoryboardImportWarning[],
): ImportedStoryboardShot | null {
  const rawVisual = asTrimmedText(record.visual);
  const rawPrompt = asTrimmedText(record.promptOverride);
  const dialogue = asTrimmedText(record.dialogue);
  const sfx = asTrimmedText(record.sfx);
  const visual = rawVisual || rawPrompt;

  // 完全空白的记录直接跳过，不制造废镜头
  if (!visual && !dialogue && !sfx) {
    warnings.push({ row: rowNumber, message: "画面描述与台词均为空，已跳过该行" });
    return null;
  }

  const parsedNo = parsePositiveNumber(record.number);
  const number = parsedNo ? Math.round(parsedNo) : fallbackIndex;

  const sizeRaw = asTrimmedText(record.shotSize);
  const shotSize = parseShotSize(sizeRaw);
  if (sizeRaw && !shotSize.matched) {
    warnings.push({ row: rowNumber, message: `未识别景别「${sizeRaw}」，已回落为中景 (MS)` });
  }

  const angleRaw = asTrimmedText(record.cameraAngle);
  const cameraAngle = parseCameraAngle(angleRaw);
  if (angleRaw && !cameraAngle.matched) {
    warnings.push({ row: rowNumber, message: `未识别机位「${angleRaw}」，已回落为平视 (eye)` });
  }

  const moveRaw = asTrimmedText(record.cameraMove);
  const cameraMove = parseCameraMove(moveRaw);
  if (moveRaw && !cameraMove.matched) {
    warnings.push({ row: rowNumber, message: `未识别运镜「${moveRaw}」，已回落为固定 (static)` });
  }

  const durationRaw = record.durationSeconds;
  const parsedDuration = parsePositiveNumber(durationRaw);
  if (durationRaw != null && String(durationRaw).trim() !== "" && !parsedDuration) {
    warnings.push({ row: rowNumber, message: `无法解析时长「${String(durationRaw).trim()}」，已回落为 5s` });
  }
  const durationSeconds = parsedDuration ? Math.max(1, Math.min(60, Math.round(parsedDuration * 10) / 10)) : 5;

  const focalLength = parsePositiveNumber(record.focalLength);
  const castNames = parseStringList(record.castNames);
  const characterRefs = parseStringList(record.characterRefs);
  const lighting = asTrimmedText(record.lighting) || undefined;
  const performance = asTrimmedText(record.performance) || undefined;
  const continuityFromPrev = parseContinuity(record.continuityFromPrev);
  const sceneHeading = asTrimmedText(record.sceneHeading) || undefined;

  if (!rawVisual && rawPrompt) {
    warnings.push({ row: rowNumber, message: "未提供画面列，已使用提示词列填充画面描述" });
  }

  return {
    id: newShotId(),
    number,
    shotSize: shotSize.value,
    cameraAngle: cameraAngle.value,
    cameraMove: cameraMove.value,
    visual,
    dialogue,
    sfx,
    durationSeconds,
    characterRefs,
    ...(castNames.length ? { castNames } : {}),
    ...(rawPrompt ? { promptOverride: rawPrompt } : {}),
    ...(focalLength ? { focalLength: Math.round(focalLength) } : {}),
    ...(lighting ? { lighting } : {}),
    ...(performance ? { performance } : {}),
    ...(continuityFromPrev ? { continuityFromPrev } : {}),
    ...(sceneHeading ? { sceneHeading } : {}),
  };
}

function mapObjectToCanonical(obj: Record<string, unknown>, inheritedScene?: string): Partial<Record<CanonicalField, unknown>> {
  const out: Partial<Record<CanonicalField, unknown>> = {};
  if (inheritedScene) out.sceneHeading = inheritedScene;
  for (const [key, value] of Object.entries(obj)) {
    const field = resolveField(key);
    if (!field) continue;
    // 若同时存在 visual 与 visualPrompt，优先不覆盖已有非空值
    if (out[field] == null || String(out[field]).trim() === "") {
      out[field] = value;
    }
  }
  return out;
}

function parseJsonStoryboard(raw: string): StoryboardImportResult {
  const warnings: StoryboardImportWarning[] = [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch (err) {
    return { shots: [], warnings: [{ row: 0, message: `JSON 解析失败：${err instanceof Error ? err.message : "格式无效"}` }], format: "json" };
  }

  const items: Array<{ record: Partial<Record<CanonicalField, unknown>>; row: number }> = [];
  const pushList = (list: unknown[], heading?: string, offset = 0) => {
    list.forEach((entry, index) => {
      const row = offset + index + 1;
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        items.push({ record: mapObjectToCanonical(entry as Record<string, unknown>, heading), row });
      } else {
        warnings.push({ row, message: "分镜条目不是对象，已跳过" });
      }
    });
  };

  if (Array.isArray(parsed)) {
    pushList(parsed);
  } else if (parsed && typeof parsed === "object") {
    const root = parsed as Record<string, unknown>;
    if (Array.isArray(root.shots)) {
      pushList(root.shots);
    } else if (Array.isArray(root.scenes)) {
      let offset = 0;
      for (const scene of root.scenes) {
        if (!scene || typeof scene !== "object") continue;
        const sceneObj = scene as Record<string, unknown>;
        const heading = asTrimmedText(sceneObj.heading ?? sceneObj.title ?? sceneObj.name) || undefined;
        const sceneShots = Array.isArray(sceneObj.shots) ? sceneObj.shots : [];
        pushList(sceneShots, heading, offset);
        offset += sceneShots.length;
      }
    } else {
      warnings.push({ row: 0, message: "JSON 根节点需为数组、{ shots: [...] } 或 { scenes: [...] }" });
    }
  } else {
    warnings.push({ row: 0, message: "JSON 内容需为数组或对象" });
  }

  const shots: ImportedStoryboardShot[] = [];
  for (const item of items) {
    const built = buildShotFromRecord(item.record, item.row, shots.length + 1, warnings);
    if (built) shots.push(built);
  }
  return { shots, warnings, format: "json" };
}

/** RFC 4180 兼容 CSV/TSV 解析器：支持引号内逗号/换行与双引号转义 ""。 */
function parseDelimitedRows(input: string, delimiter: "," | "\t"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
      continue;
    }
    if (ch === '"' && cell.length === 0) inQuotes = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((col) => col.trim() !== "")) rows.push(row);
      row = []; cell = "";
    } else cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((col) => col.trim() !== "")) rows.push(row);
  }
  return rows;
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/u, "").replace(/\|$/u, "");
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === "\\" && stripped[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isMarkdownSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/u.test(c.trim()));
}

function parseMarkdownTable(raw: string): StoryboardImportResult {
  const lines = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.includes("|"));
  if (lines.length < 2) {
    return { shots: [], warnings: [{ row: 0, message: "Markdown 表格至少需要表头与一行数据" }], format: "markdown" };
  }
  const parsedRows = lines.map(splitMarkdownRow);
  const headerIdx = parsedRows.findIndex((row, i) => i + 1 < parsedRows.length && isMarkdownSeparatorRow(parsedRows[i + 1]));
  const headers = headerIdx >= 0 ? parsedRows[headerIdx] : parsedRows[0];
  const dataStart = headerIdx >= 0 ? headerIdx + 2 : 1;
  const dataRows = parsedRows.slice(dataStart).filter((row) => !isMarkdownSeparatorRow(row));
  return buildFromTable(headers, dataRows, "markdown");
}

function buildFromTable(headers: string[], dataRows: string[][], format: StoryboardImportFormat): StoryboardImportResult {
  const warnings: StoryboardImportWarning[] = [];
  const columnFields = headers.map(resolveField);
  const recognized = columnFields.filter(Boolean).length;
  if (recognized === 0) {
    return {
      shots: [],
      warnings: [{ row: 1, message: "未识别到分镜表头（支持：镜号/景别/运镜/画面/提示词/台词/角色/时长）" }],
      format,
    };
  }

  const shots: ImportedStoryboardShot[] = [];
  dataRows.forEach((cells, idx) => {
    const rowNum = idx + 2;
    const record: Partial<Record<CanonicalField, unknown>> = {};
    columnFields.forEach((field, colIdx) => {
      if (!field) return;
      const value = cells[colIdx];
      if (value != null && value.trim() !== "" && (record[field] == null || String(record[field]).trim() === "")) {
        record[field] = value;
      }
    });
    const built = buildShotFromRecord(record, rowNum, shots.length + 1, warnings);
    if (built) shots.push(built);
  });

  return { shots, warnings, format };
}

function detectFormat(raw: string): StoryboardImportFormat {
  const trimmed = raw.replace(/^\ufeff/u, "").trim();
  if (!trimmed) return "unknown";
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return "json";

  const lines = trimmed.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const pipeLines = lines.filter((line) => line.includes("|"));
    if (pipeLines.length >= 2 && (pipeLines.some((line) => isMarkdownSeparatorRow(splitMarkdownRow(line))) || pipeLines[0].startsWith("|"))) {
      return "markdown";
    }
  }
  const firstLine = lines[0] ?? "";
  const tabs = (firstLine.match(/\t/gu) ?? []).length;
  const commas = (firstLine.match(/,/gu) ?? []).length;
  if (tabs > 0 && tabs >= commas) return "tsv";
  if (commas > 0) return "csv";
  return "unknown";
}

/** 自动识别并保真解析分镜（JSON / CSV / TSV / Markdown 表格）。 */
export function parseStoryboardImport(input: string): StoryboardImportResult {
  const cleaned = input.replace(/^\ufeff/u, "").trim();
  if (!cleaned) return { shots: [], warnings: [], format: "unknown" };

  const format = detectFormat(cleaned);
  if (format === "json") return parseJsonStoryboard(cleaned);
  if (format === "markdown") return parseMarkdownTable(cleaned);
  if (format === "tsv" || format === "csv") {
    const rows = parseDelimitedRows(cleaned, format === "tsv" ? "\t" : ",");
    if (rows.length < 2) {
      return { shots: [], warnings: [{ row: 0, message: "表格至少需要表头与一行分镜数据" }], format };
    }
    return buildFromTable(rows[0], rows.slice(1), format);
  }

  return {
    shots: [],
    warnings: [{ row: 0, message: "无法识别输入格式，请粘贴 JSON、CSV/TSV 或 Markdown 表格" }],
    format: "unknown",
  };
}

/** 把解析出的导入镜头合并进脚本 V2 内容（支持追加/替换、场次分组与自动角色名匹配）。 */
export function applyImportedStoryboard(
  prev: ScriptNodeContentV2,
  imported: readonly ImportedStoryboardShot[],
  mode: "append" | "replace",
  characterNodes: ReadonlyArray<{ id: string; title: string }> = [],
): ScriptNodeContentV2 {
  if (!imported.length) return prev;

  const stripHeading = ({ sceneHeading: _ignored, ...shot }: ImportedStoryboardShot): StoryboardShot => shot;
  const hasExplicitScenes = imported.some((shot) => Boolean(shot.sceneHeading?.trim()));

  const groupedScenes: SceneSection[] = [];
  if (hasExplicitScenes) {
    for (const shot of imported) {
      const heading = shot.sceneHeading?.trim() || "导入场次";
      const last = groupedScenes.at(-1);
      if (last && last.heading === heading) {
        last.shots.push(stripHeading(shot));
      } else {
        groupedScenes.push({
          id: newSceneId(),
          heading,
          synopsis: "",
          body: "",
          characterRefs: [],
          shots: [stripHeading(shot)],
        });
      }
    }
  } else {
    groupedScenes.push({
      id: newSceneId(),
      heading: "导入场次",
      synopsis: "",
      body: "",
      characterRefs: [],
      shots: imported.map(stripHeading),
    });
  }

  // 自动匹配已存在于画布的角色节点名 → characterRefs（不覆盖原有 refs）
  const matched = characterNodes.length
    ? matchCastToNodes(groupedScenes, [...characterNodes]).byShotId
    : {};
  const enrichedGroups = groupedScenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map((shot) => {
      const ids = matched[shot.id];
      return ids?.length
        ? { ...shot, characterRefs: [...new Set([...shot.characterRefs, ...ids])] }
        : shot;
    }),
  }));

  let nextScenes: SceneSection[];
  if (mode === "replace") {
    nextScenes = enrichedGroups;
  } else if (!hasExplicitScenes && prev.scenes.length > 0) {
    const lastIndex = prev.scenes.length - 1;
    nextScenes = prev.scenes.map((scene, i) => (
      i === lastIndex ? { ...scene, shots: [...scene.shots, ...enrichedGroups[0].shots] } : scene
    ));
  } else {
    nextScenes = [...prev.scenes, ...enrichedGroups];
  }

  return {
    ...prev,
    kind: "script",
    scenes: renumberShots(nextScenes),
  };
}
