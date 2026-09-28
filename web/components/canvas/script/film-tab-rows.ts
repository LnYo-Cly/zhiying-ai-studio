import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import type { FilmShotRow } from "./film-tab";
import type { CharacterVoiceBinding, SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-types";
import { readScriptContent } from "@/lib/zhiying/script-storyboard";
import { getWorkflowVisibleNodes } from "@/lib/zhiying/workflow-model";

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

/** 摊平 scenes → 成片镜序行（全局 number 排序；result 视频/配音回查；带场归属供轨道分组）。 */
export function buildFilmRows(
  content: ScriptNodeContentV2,
  shotMedia: ShotMediaLookup,
  assetIdOfNode: (nodeId: string) => string | undefined,
): FilmShotRow[] {
  return content.scenes
    .flatMap((scene) => scene.shots.map((shot) => ({ scene, shot })))
    .sort((a, b) => a.shot.number - b.shot.number)
    .map(({ scene, shot }: { scene: SceneSection; shot: StoryboardShot }) => {
      // ponytail: 多视频/配音候选取第一个有 url 的终态节点；配音优先 shot.audioNodeId 指定节点；时长暂无实测来源，用镜卡设定估算
      const candidates = shotMedia(shot.id);
      const video = candidates.find((m) => m.kind === "video" && m.url);
      const assetId = video?.nodeId ? assetIdOfNode(video.nodeId) : undefined;
      const audios = candidates.filter((m) => m.kind === "audio" && m.url);
      const audio = (shot.audioNodeId ? audios.find((m) => m.nodeId === shot.audioNodeId) : undefined) ?? audios[0];
      return {
        number: shot.number,
        title: shotRowTitle(shot),
        sceneId: scene.id,
        sceneHeading: scene.heading,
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

// ---- 画布侧共享查询（node-detail-drawer 与剪辑页签同一条溯源链） ----

/** shotId → result 边指向的画布媒体节点（含音频 audioUrl；卡片候选缩略条数据）。 */
export function workflowShotMedia(workflow: WorkflowDocument, scriptNodeId: WorkflowNodeId): ShotMediaLookup {
  return (shotId) => workflow.edges
    .filter((e) => e.source.nodeId === scriptNodeId && e.kind === "result" && (e.note ?? "").includes(shotId))
    .map((e) => workflow.nodes.find((n) => n.id === e.target.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n))
    .map((n) => ({
      nodeId: n.id,
      url: n.content?.kind === "image" ? n.content.url
        : n.content?.kind === "video" ? n.content.videoUrl
        : n.content?.kind === "audio" ? n.content.audioUrl
        : undefined,
      kind: n.kind,
      status: n.status ?? "default",
    }));
}

/** 画布节点 → 首个 assetId（image 源图 / video 成片资产 / 角色卡设定图解析）。 */
export function workflowAssetIdOfNode(workflow: WorkflowDocument): (nodeId: string) => string | undefined {
  return (nodeId) => {
    const n = workflow.nodes.find((item) => item.id === nodeId);
    const c = n?.content;
    // 角色卡：造型工作室设定图资产就是角色的生成源图（shot.characterRefs 经此拿源资产）。
    if (c?.kind === "character") return c.profile.previewAssetId || undefined;
    return (c?.kind === "image" || c?.kind === "video" || c?.kind === "audio") ? c.assetIds?.[0] : undefined;
  };
}

/** 角色节点列表 → 音色绑定查询（shot.characterRefs 命中角色卡时透传 parameters.audio）。 */
export function characterVoiceBindingOfNode(characterNodes: WorkflowNode[]): (nodeId: string) => CharacterVoiceBinding | undefined {
  return (nodeId) => {
    const c = characterNodes.find((item) => item.id === nodeId)?.content;
    return c?.kind === "character" ? c.profile.voice : undefined;
  };
}

/** 首个带 scenes 的 script 节点 → 成片镜序行（剪辑页签的默认初始化源）。 */
export function storyboardFilmRows(workflow: WorkflowDocument): FilmShotRow[] {
  const scriptNode = getWorkflowVisibleNodes(workflow).find((node) => node.kind === "script" && readScriptContent(node).scenes.length > 0);
  if (!scriptNode) return [];
  return buildFilmRows(readScriptContent(scriptNode), workflowShotMedia(workflow, scriptNode.id), workflowAssetIdOfNode(workflow));
}

/** 连入成片节点的媒体输入（无故事板时的兜底初始化源；按画布 x 排序）。 */
export type ConnectedMediaInput = {
  nodeId: string;
  kind: "video" | "image" | "audio";
  url: string;
  title: string;
  assetId?: string;
  durationSeconds?: number;
};

export function connectedMediaInputs(workflow: WorkflowDocument, nodeId: WorkflowNodeId): ConnectedMediaInput[] {
  const assetIdOfNode = workflowAssetIdOfNode(workflow);
  return workflow.edges
    .filter((e) => e.target.nodeId === nodeId)
    .map((e) => workflow.nodes.find((n) => n.id === e.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n))
    .sort((a, b) => a.box.x - b.box.x)
    .flatMap((n): ConnectedMediaInput[] => {
      const c = n.content;
      if (n.kind === "video" && c?.kind === "video" && c.videoUrl) {
        return [{ nodeId: n.id, kind: "video", url: c.videoUrl, title: n.title, assetId: assetIdOfNode(n.id), durationSeconds: c.settings?.durationSeconds }];
      }
      if (n.kind === "image" && c?.kind === "image" && c.url) {
        return [{ nodeId: n.id, kind: "image", url: c.url, title: n.title, assetId: assetIdOfNode(n.id) }];
      }
      if (n.kind === "audio" && c?.kind === "audio" && c.audioUrl) {
        return [{ nodeId: n.id, kind: "audio", url: c.audioUrl, title: n.title, assetId: assetIdOfNode(n.id), durationSeconds: c.durationMs ? c.durationMs / 1000 : undefined }];
      }
      return [];
    });
}

export type FilmSceneGroup = { sceneId: string; heading: string; rows: FilmShotRow[] };

/**
 * 镜序行按场分组（时间轨道渲染用）：number 排序后按 sceneId 连续段切组，
 * 组内下标与 scene.shots 下标一致（renumberShots 保证场镜连续），onReorderShots 直接透传。
 */
export function groupFilmScenes(rows: FilmShotRow[]): FilmSceneGroup[] {
  const groups: FilmSceneGroup[] = [];
  for (const row of [...rows].sort((a, b) => a.number - b.number)) {
    const last = groups[groups.length - 1];
    if (last && last.sceneId === row.sceneId) last.rows.push(row);
    else groups.push({ sceneId: row.sceneId, heading: row.sceneHeading, rows: [row] });
  }
  return groups;
}
