import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import type { FilmShotRow } from "./film-tab";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";

type ShotMediaLookup = (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];

/** 脚本画幅（content.aspectRatio ?? "16:9"）：合成提交与顶栏 badge 共用。 */
export function filmAspectRatio(content: Pick<ScriptNodeContentV2, "aspectRatio"> | undefined): FilmAspectRatio {
  return content?.aspectRatio ?? "16:9";
}

/** srt 时间码 HH:MM:SS,mmm。 */
export function srtTimecode(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor(totalMs / 60_000) % 60;
  const s = Math.floor(totalMs / 1000) % 60;
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

/**
 * 就绪镜序 → srt 文本（时间轴对齐合成产物：非就绪镜不占时长；无实测用行内估算）。
 * 只输出 dialogue 非空的镜，序号按输出顺序重排。
 */
export function buildSrt(rows: FilmShotRow[]): string {
  let cursor = 0;
  let index = 0;
  const blocks: string[] = [];
  for (const row of [...rows].sort((a, b) => a.number - b.number)) {
    if (!row.ready) continue; // 未就绪镜不进合成产物，不占时间轴
    const start = cursor;
    cursor += row.durationSeconds;
    const text = row.dialogue?.trim();
    if (!text) continue;
    index += 1;
    blocks.push(`${index}\n${srtTimecode(start)} --> ${srtTimecode(cursor)}\n${text}\n`);
  }
  return blocks.join("\n");
}

/** 行标题：visual 首个语义段（到首个标点/空白截断）前 10 字，缺省「镜头 N」。 */
export function shotRowTitle(shot: Pick<StoryboardShot, "number" | "visual">): string {
  const head = shot.visual?.replace(/[，。,.\s].*$/u, "").trim().slice(0, 10);
  return head || `镜头 ${shot.number}`;
}

/** 摊平 scenes → 成片镜序行（全局 number 排序；result 视频/配音回查）。 */
export function buildFilmRows(
  content: ScriptNodeContentV2,
  shotMedia: ShotMediaLookup,
  assetIdOfNode: (nodeId: string) => string | undefined,
): FilmShotRow[] {
  return content.scenes
    .flatMap((scene) => scene.shots)
    .sort((a, b) => a.number - b.number)
    .map((shot: StoryboardShot) => {
      // ponytail: 多视频/配音候选取第一个有 url 的终态节点；配音优先 shot.audioNodeId 指定节点；时长暂无实测来源，用镜卡设定估算
      const candidates = shotMedia(shot.id);
      const video = candidates.find((m) => m.kind === "video" && m.url);
      const assetId = video?.nodeId ? assetIdOfNode(video.nodeId) : undefined;
      const audios = candidates.filter((m) => m.kind === "audio" && m.url);
      const audio = (shot.audioNodeId ? audios.find((m) => m.nodeId === shot.audioNodeId) : undefined) ?? audios[0];
      return {
        number: shot.number,
        title: shotRowTitle(shot),
        videoNodeId: video?.nodeId,
        videoUrl: video?.url,
        assetId,
        audioAssetId: audio?.nodeId ? assetIdOfNode(audio.nodeId) : undefined,
        dialogue: shot.dialogue ?? "",
        durationSeconds: shot.durationSeconds,
        measured: false,
        transition: shot.continuityFromPrev ?? "cut",
        ready: Boolean(video?.url && assetId),
      };
    });
}
