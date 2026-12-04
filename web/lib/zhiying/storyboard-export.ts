/**
 * 分镜表对称导出纯模块（零依赖）：
 * 与 storyboard-import.ts 表头与字段语义完全对齐，支持 Markdown / CSV（含 UTF-8 BOM）/ JSON 往返无损导入。
 */

import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "./workflow-types";

export type StoryboardExportFormat = "markdown" | "csv" | "json";

const HEADERS = ["场次", "镜号", "景别", "机位", "运镜", "画面描述", "台词", "音效", "角色", "时长", "提示词"] as const;

interface FlatShotRow {
  scene: SceneSection;
  shot: StoryboardShot;
}

function flattenShots(content: ScriptNodeContentV2): FlatShotRow[] {
  return content.scenes.flatMap((scene) => scene.shots.map((shot) => ({ scene, shot })));
}

export function countExportableShots(content: ScriptNodeContentV2): number {
  return content.scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
}

function rowValues({ scene, shot }: FlatShotRow): string[] {
  return [
    scene.heading,
    String(shot.number),
    shot.shotSize,
    shot.cameraAngle,
    shot.cameraMove,
    shot.visual,
    shot.dialogue,
    shot.sfx,
    (shot.castNames ?? []).join("、"),
    String(shot.durationSeconds),
    shot.promptOverride ?? "",
  ];
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/gu, "\\|").replace(/\r?\n/gu, " ").trim();
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/u.test(value)) {
    return `"${value.replace(/"/gu, '""')}"`;
  }
  return value;
}

/** 导出标准 GFM Markdown 分镜表（可直接粘贴到飞书/Notion/Git 或保真回导）。 */
export function serializeStoryboardMarkdown(content: ScriptNodeContentV2): string {
  const rows = flattenShots(content);
  if (!rows.length) return "";
  const headerLine = `| ${HEADERS.join(" | ")} |`;
  const sepLine = `| ${HEADERS.map(() => "---").join(" | ")} |`;
  const bodyLines = rows.map((row) => `| ${rowValues(row).map(escapeMarkdownCell).join(" | ")} |`);
  return [headerLine, sepLine, ...bodyLines].join("\n").concat("\n");
}

/** 导出 RFC 4180 CSV（含 UTF-8 BOM 方便 Windows Excel 直接打开中文不乱码）。 */
export function serializeStoryboardCsv(content: ScriptNodeContentV2): string {
  const rows = flattenShots(content);
  if (!rows.length) return "";
  const lines = [
    HEADERS.map(escapeCsvCell).join(","),
    ...rows.map((row) => rowValues(row).map(escapeCsvCell).join(",")),
  ];
  return `\ufeff${lines.join("\r\n")}\r\n`;
}

/** 导出结构化分镜 JSON（按场分组，保留全部扩展导演字段）。 */
export function serializeStoryboardJson(content: ScriptNodeContentV2): string {
  const scenes = content.scenes
    .filter((scene) => scene.shots.length > 0)
    .map((scene) => ({
      heading: scene.heading,
      ...(scene.synopsis ? { synopsis: scene.synopsis } : {}),
      shots: scene.shots.map((shot) => ({
        number: shot.number,
        shotSize: shot.shotSize,
        cameraAngle: shot.cameraAngle,
        cameraMove: shot.cameraMove,
        visual: shot.visual,
        dialogue: shot.dialogue,
        sfx: shot.sfx,
        durationSeconds: shot.durationSeconds,
        ...(shot.castNames?.length ? { castNames: shot.castNames } : {}),
        ...(shot.promptOverride ? { promptOverride: shot.promptOverride } : {}),
        ...(shot.focalLength ? { focalLength: shot.focalLength } : {}),
        ...(shot.lighting ? { lighting: shot.lighting } : {}),
        ...(shot.performance ? { performance: shot.performance } : {}),
        ...(shot.continuityFromPrev ? { continuityFromPrev: shot.continuityFromPrev } : {}),
      })),
    }));
  return JSON.stringify({ aspectRatio: content.aspectRatio, scenes }, null, 2).concat("\n");
}

export function storyboardExportFilename(format: StoryboardExportFormat, prefix = "zhiying-storyboard"): string {
  const safe = prefix.trim().replace(/[\\/:*?"<>|]+/gu, "-") || "zhiying-storyboard";
  const ext = format === "markdown" ? "md" : format === "csv" ? "csv" : "json";
  return `${safe}.${ext}`;
}
