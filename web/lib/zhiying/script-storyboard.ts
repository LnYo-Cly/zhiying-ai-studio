/**
 * 剧本/分镜 schema 纯函数：层级读写、旧数据兼容、场序/镜号维护、过期标记。
 * 单一事实源 = ScriptNodeContentV2；旧 { kind:"script"; shots } 读取时包默认场。
 */

import type { SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "./workflow-types";

export const SHOT_SIZE_LABELS: Record<string, string> = {
  ECU: "大特写", CU: "特写", MCU: "中近景", MS: "中景", WS: "全景", EWS: "远景",
};
export const CAMERA_ANGLE_LABELS: Record<string, string> = {
  eye: "平视", low: "仰拍", high: "俯拍", dutch: "斜角", overhead: "顶拍",
};
export const CAMERA_MOVE_LABELS: Record<string, string> = {
  static: "固定", pan: "横摇", tilt: "纵摇", "dolly-in": "推镜", "dolly-out": "拉镜",
  tracking: "跟拍", crane: "升降", handheld: "手持", orbit: "环绕",
};

export function newSceneId(): string {
  return `sc_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}
export function newShotId(): string {
  return `sh_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}

/** 读取：节点 content → V2（旧 shots 包默认场；无 content 空结构）。 */
export function readScriptContent(node: WorkflowNode): ScriptNodeContentV2 {
  const c = node.content;
  if (c && c.kind === "script" && "scenes" in c) return c;
  // 旧格式：平铺 shots → 单默认场（向后兼容）
  if (c && c.kind === "script" && "shots" in c && Array.isArray(c.shots) && c.shots.length) {
    return {
      kind: "script",
      scenes: [{
        id: newSceneId(),
        heading: "默认场",
        synopsis: "",
        body: "",
        characterRefs: [],
        shots: c.shots.map((legacy, i) => ({
          id: newShotId(),
          number: legacy.number || i + 1,
          shotSize: sizeFromText(legacy.shotType),
          cameraAngle: "eye",
          cameraMove: moveFromText(legacy.cameraMove),
          visual: legacy.visual,
          dialogue: legacy.dialogue,
          sfx: "",
          durationSeconds: legacy.duration || 5,
          characterRefs: [],
        })),
      }],
    };
  }
  return { kind: "script", scenes: [] };
}

function sizeFromText(text: string): SceneSection["shots"][number]["shotSize"] {
  const t = text ?? "";
  if (t.includes("特") && !t.includes("大")) return "CU" as const;
  if (t.includes("大特")) return "ECU" as const;
  if (t.includes("近")) return "MCU" as const;
  if (t.includes("全")) return "WS" as const;
  if (t.includes("远")) return "EWS" as const;
  return "MS" as const;
}

function moveFromText(text: string): SceneSection["shots"][number]["cameraMove"] {
  const t = text ?? "";
  if (t.includes("推")) return "dolly-in" as const;
  if (t.includes("拉")) return "dolly-out" as const;
  if (t.includes("摇") || t.includes("横")) return "pan" as const;
  if (t.includes("跟") || t.includes("移")) return "tracking" as const;
  if (t.includes("升") || t.includes("降") || t.includes("吊")) return "crane" as const;
  if (t.includes("手持")) return "handheld" as const;
  if (t.includes("环") || t.includes("旋")) return "orbit" as const;
  return "static" as const;
}

/** 场序重排后重编全局镜号（1..N 连续）。 */
export function renumberShots(scenes: SceneSection[]): SceneSection[] {
  let n = 0;
  return scenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map((shot) => ({ ...shot, number: ++n })),
  }));
}

/** 解析场景头 "INT. 天台 - 夜" → { slug, location, time }。 */
export function parseHeading(heading: string): { interior: boolean | null; location: string; time: string } {
  const m = /^(INT\.|EXT\.|内|外|内外)?\s*(.+?)\s*[-—–]\s*(.+)$/.exec(heading.trim());
  if (!m) return { interior: null, location: heading.trim(), time: "" };
  const tag = m[1] ?? "";
  return { interior: /^(INT|内)/i.test(tag) ? true : /^(EXT|外)/i.test(tag) ? false : null, location: m[2].trim(), time: m[3].trim() };
}

/** 生成 prompt 三段式：visual + 运镜/景别指令 + 台词音效段（可空拼接）。 */
export function shotToImagePrompt(shot: StoryboardShot, scene?: SceneSection): string {
  const parts: string[] = [];
  if (scene) {
    const head = parseHeading(scene.heading);
    if (head.location) parts.push(head.location + (head.time ? `，${head.time}` : ""));
  }
  parts.push(SHOT_SIZE_LABELS[shot.shotSize] ?? "");
  parts.push(shot.visual);
  const audio = [shot.dialogue?.trim(), shot.sfx?.trim()].filter(Boolean).join("，");
  if (audio) parts.push(`声音：${audio}`);
  return parts.filter(Boolean).join("，");
}

/** 视频 prompt：画面 + 运镜指令（Veo 三段式共识）。 */
export function shotToVideoPrompt(shot: StoryboardShot, scene?: SceneSection): string {
  const base = shotToImagePrompt(shot, scene);
  const move = CAMERA_MOVE_LABELS[shot.cameraMove] ?? "";
  return move ? `${base}，运镜：${move}` : base;
}

/** 拆镜结果（AI 返回）→ V2 content（保留既有 id：同场重拆时保留 locationRef/characterRefs）。 */
export function mergeBreakdown(prev: ScriptNodeContentV2, scenes: SceneSection[], opts?: { keepIds?: boolean }): ScriptNodeContentV2 {
  const prevById = new Map(prev.scenes.map((s) => [s.id, s]));
  const merged = scenes.map((scene) => {
    const old = opts?.keepIds ? [...prevById.values()].find((s) => s.heading === scene.heading) : undefined;
    return {
      ...scene,
      id: old?.id ?? newSceneId(),
      locationRef: old?.locationRef ?? scene.locationRef,
      characterRefs: old?.characterRefs ?? scene.characterRefs ?? [],
      stale: false,
    };
  });
  return { kind: "script", screenplay: prev.screenplay, scenes: renumberShots(merged) };
}

/** 进度统计（画布节点卡 + 抽屉底部总览共用）。 */
export function scriptProgress(content: ScriptNodeContentV2): {
  total: number;
  withFirstFrame: number;
  generating: number;
  staleScenes: number;
} {
  let total = 0, withFirstFrame = 0, staleScenes = 0;
  const generating = 0; // ponytail: 单镜生成态不在 content 里，字段保留恒 0（读取方均为可选展示）
  for (const scene of content.scenes) {
    if (scene.stale) staleScenes += 1;
    for (const shot of scene.shots) {
      total += 1;
      if (shot.firstFrameNodeId) withFirstFrame += 1;
    }
  }
  return { total, withFirstFrame, generating, staleScenes };
}
