import { isTimelineAgentOpKind, type AgentOperation, type TimelineAgentOpKind } from "./agent-operation-model";
import { getWorkflowNode, type WorkflowDocument, type WorkflowNodeId } from "./workflow-model";
import type { WorkspaceOp } from "./workspace-ops";
import { nodeTimeline, smartClipContentWith } from "@/components/canvas/script/smart-clip/film-timeline-store";
import { findClip, trackOf, type TimelineProject, type TimelineTrack, type TrackClip } from "@/components/canvas/script/smart-clip/timeline-model";
import {
  addCaptionItem, duplicateClips, moveClip, removeClips, setTrackFlag, splitClipsAt, trimClip, updateClip,
} from "@/components/canvas/script/smart-clip/timeline-ops";

/**
 * timeline.* 词表（对话式剪辑）→ update-node WorkspaceOp 桥。
 *
 * TimelineProject 挂在 smart-clip 节点 content.timeline 上，是 WorkflowDocument 的
 * 一部分——每条 agent op 读出该节点工程、跑 timeline-ops 纯函数、经
 * smartClipContentWith 整体写回 content，产出一条 update-node WorkspaceOp；
 * 应用/撤销/协作沿用既有 WorkspaceOp 链路，纯前端闭环。
 *
 * 契约（后端 StudioWorkspaceOps 校验、模型面 tool schema 声明的 canonical 词表）：
 * - 节点定位：operation.targetNodeId 或 payload.nodeId，缺/非 smart-clip/无时间线 → 跳过；
 * - timeline.split          { atSeconds:seconds; clipIds?:string[] }   播放点劈切，clipIds 限定范围
 * - timeline.trim           { clipId:string; edge:"start"|"end"; toSeconds:seconds }
 *                           边裁语义：edge=end → outPoint = inPoint + (to - start)；
 *                           edge=start → start/inPoint 同步平移（左缘拖动，右缘不动）
 * - timeline.removeClips    { clipIds:string[] }；引用 id 必须全部存在
 * - timeline.moveClip       { clipId:string; startSeconds:seconds; trackId?:string }（绝对落位秒）
 * - timeline.duplicateClips { clipIds:string[]; dtSeconds:seconds }（克隆平移，新 id）
 * - timeline.updateClip     { clipId:string; patch:{title?|text?|volume?|transitionOut?|transitionMs?|start?|duration?} }
 *                           start→时间线重落位(moveClip)；duration→源内 outPoint=inPoint+duration(trimClip)；
 *                           其余字段直改(updateClip)，至少一项
 * - timeline.addCaption     { text:string; start:seconds; duration:seconds; title? }
 * - timeline.setTrackFlag   { trackId:string; muted?|hidden?|locked?|name? }（至少一项）
 *
 * seconds 容忍 number | "12.5" | "1:23" | "1:02:03.5"（后端校验同源放行，前端在此解析）。
 * 校验：clipId/trackId 存在性、时间数值有限性、字幕文本非空；
 * 未知节点/kind/非法参数/模型拒写（如 locked 轨）一律返回 null 干净跳过，由调用方计数 skipped。
 */
// 词表词汇唯一来源是 agent-operation-model（AgentOperationKind 联合同层）；此处 re-export 供既有调用方。
export { isTimelineAgentOpKind, TIMELINE_AGENT_OP_KINDS } from "./agent-operation-model";
export type { TimelineAgentOpKind } from "./agent-operation-model";

export type TimelineOpPlan = {
  nodeId: WorkflowNodeId;
  op: WorkspaceOp;
  /** 本条 op 应用后的工程（同批次连击同一节点时供下一条接续读）。 */
  project: TimelineProject;
};

/**
 * 解析单条 timeline.* AgentOperation → update-node WorkspaceOp。
 * working 是同批次内「节点 → 已应用工程」覆盖表：多条 op 落同一 smart-clip 节点时
 * 后续 op 读前序结果（顺序应用，后一条 update-node 的 content 全量覆盖前一条）。
 * 返回 null = 干净跳过。
 */
export function planTimelineWorkspaceOp(
  operation: AgentOperation,
  workflow: WorkflowDocument,
  working?: Map<WorkflowNodeId, TimelineProject>,
): TimelineOpPlan | null {
  const kind: string = operation.kind;
  if (!isTimelineAgentOpKind(kind)) return null;
  const payload = isRecord(operation.payload) ? operation.payload : {};
  const nodeId = (operation.targetNodeId ?? str(payload.nodeId)) as WorkflowNodeId | undefined;
  if (!nodeId) return null;
  const node = getWorkflowNode(workflow, nodeId);
  if (!node) return null;
  const project = working?.get(nodeId) ?? nodeTimeline(node);
  if (!project) return null;
  const next = applyTimelineAgentOp(project, kind, payload);
  // 纯函数未改动的（same reference）同样计跳过——避免产出无变化的 update-node。
  if (!next || next === project) return null;
  working?.set(nodeId, next);
  return { nodeId, project: next, op: { kind: "update-node", nodeId, content: smartClipContentWith(next, node.content) } };
}

function applyTimelineAgentOp(project: TimelineProject, kind: TimelineAgentOpKind, p: Record<string, unknown>): TimelineProject | null {
  switch (kind) {
    case "timeline.split": {
      const at = numberish(p.atSeconds);
      if (at === undefined) return null;
      const only = clipIdsOf(p);
      if (only.length && !only.every((id) => findClip(project, id))) return null;
      return splitClipsAt(project, at, only.length ? new Set(only) : undefined);
    }
    case "timeline.trim": {
      const clipId = str(p.clipId);
      const edge = str(p.edge);
      const to = numberish(p.toSeconds);
      const hit = clipId ? findClip(project, clipId) : null;
      if (!clipId || !hit || to === undefined || (edge !== "start" && edge !== "end")) return null;
      // edge=end：右缘裁到时间线时刻 to → outPoint = inPoint + (to - start)。
      // edge=start：左缘裁到 to → start/inPoint 同向平移 dx（trimClip 的 start+inPoint 语义），右缘不动。
      const patch = edge === "end"
        ? { outPoint: hit.clip.inPoint + (to - hit.clip.start) }
        : { start: to, inPoint: hit.clip.inPoint + (to - hit.clip.start) };
      return trimClip(project, clipId, patch);
    }
    case "timeline.removeClips": {
      const ids = clipIdsOf(p);
      if (!ids.length || !ids.every((id) => findClip(project, id))) return null;
      return removeClips(project, ids);
    }
    case "timeline.moveClip": {
      const clipId = str(p.clipId);
      const start = numberish(p.startSeconds);
      if (!clipId || start === undefined || !findClip(project, clipId)) return null;
      // trackId 缺省 = 同轨平移；给了未知/异类轨由 moveClip 回落源轨收敛。
      return moveClip(project, clipId, { trackId: str(p.trackId), start });
    }
    case "timeline.duplicateClips": {
      const ids = clipIdsOf(p);
      const dt = numberish(p.dtSeconds);
      if (!ids.length || dt === undefined || !ids.every((id) => findClip(project, id))) return null;
      return duplicateClips(project, ids, dt);
    }
    case "timeline.updateClip": {
      const clipId = str(p.clipId);
      if (!clipId || !isRecord(p.patch) || !findClip(project, clipId)) return null;
      return applyClipPatch(project, clipId, p.patch);
    }
    case "timeline.addCaption": {
      const text = str(p.text);
      const start = numberish(p.start);
      const duration = numberish(p.duration);
      if (!text || start === undefined || duration === undefined) return null;
      return addCaptionItem(project, { start, duration, text, title: str(p.title) });
    }
    case "timeline.setTrackFlag": {
      const trackId = str(p.trackId);
      if (!trackId || !trackOf(project, trackId)) return null;
      const patch: Partial<Pick<TimelineTrack, "muted" | "hidden" | "locked" | "name">> = {};
      for (const key of ["muted", "hidden", "locked"] as const) {
        if (p[key] === undefined) continue;
        if (typeof p[key] !== "boolean") return null;
        patch[key] = p[key] as boolean;
      }
      if (p.name !== undefined) {
        const name = str(p.name);
        if (!name) return null;
        patch.name = name;
      }
      if (!Object.keys(patch).length) return null;
      return setTrackFlag(project, trackId, patch);
    }
  }
}

/**
 * canonical patch{title?,text?,volume?,transitionOut?,transitionMs?,start?,duration?}：
 * 字段类经 updateClip；start 经 moveClip（绝对落位+碰撞收敛）；
 * duration 经 trimClip 写 outPoint = inPoint + duration。无有效字段 → null。
 */
function applyClipPatch(project: TimelineProject, clipId: string, patch: Record<string, unknown>): TimelineProject | null {
  const fields: Partial<Pick<TrackClip, "title" | "transitionOut" | "transitionMs" | "volume" | "text">> = {};
  if (patch.title !== undefined) {
    const title = str(patch.title);
    if (!title) return null;
    fields.title = title;
  }
  if (patch.text !== undefined) {
    if (typeof patch.text !== "string") return null;
    fields.text = patch.text;
  }
  if (patch.volume !== undefined) {
    const volume = numberish(patch.volume);
    if (volume === undefined) return null;
    fields.volume = Math.min(1, Math.max(0, volume));
  }
  if (patch.transitionOut !== undefined) {
    if (patch.transitionOut !== "cut" && patch.transitionOut !== "dissolve") return null;
    fields.transitionOut = patch.transitionOut;
  }
  if (patch.transitionMs !== undefined) {
    const transitionMs = numberish(patch.transitionMs);
    if (transitionMs === undefined) return null;
    fields.transitionMs = transitionMs;
  }
  const start = patch.start === undefined ? undefined : numberish(patch.start);
  const duration = patch.duration === undefined ? undefined : numberish(patch.duration);
  if ((patch.start !== undefined && start === undefined) || (patch.duration !== undefined && duration === undefined)) return null;

  let next = project;
  if (Object.keys(fields).length) next = updateClip(next, clipId, fields);
  if (start !== undefined) next = moveClip(next, clipId, { start });
  if (duration !== undefined) {
    const hit = findClip(next, clipId);
    if (!hit) return null;
    next = trimClip(next, clipId, { outPoint: hit.clip.inPoint + duration });
  }
  return next === project ? null : next;
}

/** canonical clipIds：非空数组的元素过滤。 */
function clipIdsOf(p: Record<string, unknown>): string[] {
  if (!Array.isArray(p.clipIds)) return [];
  return p.clipIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const str = (value: unknown): string | undefined => {
  const text = typeof value === "string" ? value.trim() : "";
  return text || undefined;
};

/**
 * 容错数值解析：number | "12.5" | "1:23" | "1:02:03.5" → number。
 * 模型经后端透传的 payload 里数值字段可能是字符串形态；非法一律 undefined（整 op 跳过）。
 * 词表与后端 StudioWorkspaceOps.NUMBERISH_TEXT 严格同形。
 */
const numberish = (value: unknown): number | undefined => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  // "mm:ss(.fff)" 或 "hh:mm:ss(.fff)"：h 可选，m/s 限 0-59。
  const clock = /^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/.exec(text);
  if (!clock) return undefined;
  return (clock[1] === undefined ? 0 : Number(clock[1])) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
};
