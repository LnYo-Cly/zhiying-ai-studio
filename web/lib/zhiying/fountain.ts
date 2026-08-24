/**
 * Fountain 剧本导入导出纯函数。
 * 导出：每场「场景头行 + 空行 + 正文」，场间双空行；正文优先用 body，
 * body 为空时由 shots 合成（visual 作动作行、dialogue 作对白块）。
 * 导入：按场景头切段，对白块原样留在 body（不强解析角色），shots 留空待 AI 拆镜。
 */
import { newSceneId } from "./script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "./workflow-types";

/** 场景头行：INT./EXT./内/外/内外 开头且带 - — – 分隔（时间）。 */
const SCENE_HEADING_RE = /^\s*(INT\.|EXT\.|内|外|内外)[^\n]*[-—–]/u;

/** @param characterNames 画布 character 节点 id → 标题，用于对白块角色 cue；缺失用「旁白」。 */
export function scenesToFountain(
  content: ScriptNodeContentV2,
  characterNames?: Record<string, string>,
): string {
  return content.scenes
    .map((scene) => {
      const body = scene.body.trim() || bodyFromShots(scene.shots, characterNames);
      return body ? `${scene.heading.trim()}\n\n${body}` : scene.heading.trim();
    })
    .filter(Boolean)
    .join("\n\n\n");
}

/** shots → 正文：visual 作动作行，dialogue 作对白块（角色 cue 大写近似居中 + 次行台词）。 */
function bodyFromShots(shots: StoryboardShot[], characterNames?: Record<string, string>): string {
  const blocks: string[] = [];
  for (const shot of shots) {
    if (shot.visual.trim()) blocks.push(shot.visual.trim());
    if (shot.dialogue.trim()) {
      const ref = shot.characterRefs[0];
      const cue = (ref != null ? characterNames?.[ref] : undefined)?.trim() || "旁白";
      blocks.push(`${centerLine(cue.toUpperCase())}\n${shot.dialogue.trim()}`);
    }
  }
  return blocks.join("\n\n");
}

/** Fountain 角色 cue 惯例是居中大写行；纯文本用 60 列内 padStart 近似（解析器只认大写行）。 */
function centerLine(text: string): string {
  return text.padStart(Math.floor((60 + text.length) / 2));
}

/** 文本 → 场列表；场景头之前的内容全进「默认场」。 */
export function fountainToScenes(text: string): SceneSection[] {
  const scenes: { heading: string; body: string[] }[] = [];
  let current: { heading: string; body: string[] } | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (SCENE_HEADING_RE.test(line)) {
      current = { heading: line.trim(), body: [] };
      scenes.push(current);
    } else if (current) {
      current.body.push(line);
    } else if (line.trim()) {
      current = { heading: "默认场", body: [line] };
      scenes.push(current);
    }
  }
  return scenes.map(({ heading, body }) => ({
    id: newSceneId(),
    heading,
    synopsis: "",
    body: body.join("\n").trim(),
    characterRefs: [],
    shots: [],
  }));
}
