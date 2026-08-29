import { parseHeading } from "@/lib/zhiying/script-storyboard";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

/**
 * 剧本 Tab 场景导航元数据（Final Draft Scene Navigator 心智）：
 * 时长预估 + 场号/内外景/时间标签，供大纲栏行、场块头、底部统计共用。
 */

/** 场时长：有 shots 用镜头时长和（真实），无 shots 用「正文行数×4s + 台词行×3s」粗估。 */
export function sceneEstimateSeconds(scene: SceneSection): { seconds: number; source: "shots" | "estimate" } {
  if (scene.shots.length > 0) {
    return { seconds: scene.shots.reduce((sum, shot) => sum + (shot.durationSeconds || 0), 0), source: "shots" };
  }
  const lines = scene.body.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  // ponytail: 台词行≈「林晚：…」前缀行——前 12 字内出现冒号（半角/全角 0xff1a）即算，启发式够用
  const dialogues = lines.filter((line) => {
    const head = line.slice(0, 12);
    for (let i = 0; i < head.length; i += 1) {
      const code = head.charCodeAt(i);
      if (code === 0x3a || code === 0xff1a) return true;
    }
    return false;
  }).length;
  return { seconds: lines.length * 4 + dialogues * 3, source: "estimate" };
}

/** 秒数标签：真实时长「8 镜 · 32s」/ 粗估「约 45s」。 */
export function sceneSecondsLabel(scene: SceneSection): string {
  const { seconds, source } = sceneEstimateSeconds(scene);
  return source === "shots" ? `${scene.shots.length} 镜 · ${seconds}s` : `约 ${seconds}s`;
}

/** 场导航行元数据：场号（index+1）+ 内外景 + 时间 chip 文本 + 秒数标签。 */
export function formatSceneMeta(scene: SceneSection, index: number): {
  number: number;
  intExt: string;
  time: string;
  secondsLabel: string;
} {
  const head = parseHeading(scene.heading);
  return {
    number: index + 1,
    intExt: head.interior === true ? "INT" : head.interior === false ? "EXT" : "",
    time: head.time,
    secondsLabel: sceneSecondsLabel(scene),
  };
}

/** 全片时长文案：「全片约 3 分 24 秒」（<60s 只报秒）。 */
export function formatTotalRuntime(scenes: SceneSection[]): string {
  const total = scenes.reduce((sum, scene) => sum + sceneEstimateSeconds(scene).seconds, 0);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `全片约 ${minutes} 分 ${seconds} 秒` : `全片约 ${seconds} 秒`;
}
