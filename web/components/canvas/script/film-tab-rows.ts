import type { FilmShotRow } from "./film-tab";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";

type ShotMediaLookup = (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];

/** 摊平 scenes → 成片镜序行（全局 number 排序；result 视频回查）。 */
export function buildFilmRows(
  content: ScriptNodeContentV2,
  shotMedia: ShotMediaLookup,
  assetIdOfNode: (nodeId: string) => string | undefined,
): FilmShotRow[] {
  return content.scenes
    .flatMap((scene) => scene.shots)
    .sort((a, b) => a.number - b.number)
    .map((shot: StoryboardShot) => {
      // ponytail: 多视频候选取第一个有 url 的终态节点；时长暂无实测来源，用镜卡设定估算
      const video = shotMedia(shot.id).find((m) => m.kind === "video" && m.url);
      const assetId = video?.nodeId ? assetIdOfNode(video.nodeId) : undefined;
      return {
        number: shot.number,
        title: `镜头 ${shot.number}`,
        videoNodeId: video?.nodeId,
        videoUrl: video?.url,
        assetId,
        durationSeconds: shot.durationSeconds,
        measured: false,
        transition: shot.continuityFromPrev ?? "cut",
        ready: Boolean(video?.url && assetId),
      };
    });
}
