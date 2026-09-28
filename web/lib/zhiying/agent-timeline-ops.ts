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
 * 契约（与后端 agent 约定的词表；kind 字符串在 AgentOperationKind 联合落地前先行）：
 * - 节点定位：operation.targetNodeId 或 payload.nodeId，缺/非 smart-clip/无时间线 → 跳过；
 * - timeline.split          { at:number; clipIds?:string[] }   播放点劈切，clipIds 限定范围
 * - timeline.trim           { clipId:string; start?+inPoint?|inPoint?|outPoint?; maxSourceSeconds? }
 *                           start 仅与 inPoint 同给时生效（左缘拖动语义，见 trimClip）
 * - timeline.removeClips    { clipIds:string[] }（或单数 clipId）；引用 id 必须全部存在
 * - timeline.moveClip       { clipId:string; start:number; trackId?:string }（绝对落位秒）
 * - timeline.duplicateClips { clipIds:string[]; dtSeconds:number }（克隆平移，新 id）
 * - timeline.updateClip     { clipId:string; title?|text?|volume?|transitionOut?|transitionMs? }（至少一项）
 * - timeline.addCaption     { text:string; start?:number=0; duration?:number=2; title? }
 * - timeline.setTrackFlag   { trackId:string; muted?|hidden?|locked?|name? }（至少一项）
 *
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
      const at = num(p.at);
      if (at === undefined) return null;
      const only = clipIdsOf(p);
      if (only.length && !only.every((id) => findClip(project, id))) return null;
      return splitClipsAt(project, at, only.length ? new Set(only) : undefined);
    }
    case "timeline.trim": {
      const clipId = str(p.clipId);
      if (!clipId || !findClip(project, clipId)) return null;
      const start = optNum(p, "start");
      const inPoint = optNum(p, "inPoint");
      const outPoint = optNum(p, "outPoint");
      const maxSource = optNum(p, "maxSourceSeconds");
      if (start === null || inPoint === null || outPoint === null || maxSource === null) return null;
      const patch = {
        ...(start !== undefined ? { start } : {}),
        ...(inPoint !== undefined ? { inPoint } : {}),
        ...(outPoint !== undefined ? { outPoint } : {}),
      };
      if (!Object.keys(patch).length) return null;
      return trimClip(project, clipId, patch, maxSource);
    }
    case "timeline.removeClips": {
      const ids = clipIdsOf(p);
      if (!ids.length || !ids.every((id) => findClip(project, id))) return null;
      return removeClips(project, ids);
    }
    case "timeline.moveClip": {
      const clipId = str(p.clipId);
      const start = num(p.start);
      if (!clipId || start === undefined || !findClip(project, clipId)) return null;
      // trackId 缺省 = 同轨平移；给了未知/异类轨由 moveClip 回落源轨收敛。
      return moveClip(project, clipId, { trackId: str(p.trackId), start });
    }
    case "timeline.duplicateClips": {
      const ids = clipIdsOf(p);
      const dt = num(p.dtSeconds);
      if (!ids.length || dt === undefined || !ids.every((id) => findClip(project, id))) return null;
      return duplicateClips(project, ids, dt);
    }
    case "timeline.updateClip": {
      const clipId = str(p.clipId);
      if (!clipId || !findClip(project, clipId)) return null;
      const patch = clipPatch(p);
      return patch ? updateClip(project, clipId, patch) : null;
    }
    case "timeline.addCaption": {
      const text = str(p.text);
      if (!text) return null;
      const start = optNum(p, "start");
      const duration = optNum(p, "duration");
      if (start === null || duration === null) return null;
      return addCaptionItem(project, { start: start ?? 0, duration: duration ?? 2, text, title: str(p.title) });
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

/** updateClip 字段补丁：提供了字段但值非法 → 整条作废（null）；空补丁 → null。 */
function clipPatch(p: Record<string, unknown>): Parameters<typeof updateClip>[2] | null {
  const patch: Partial<Pick<TrackClip, "title" | "transitionOut" | "transitionMs" | "volume" | "text">> = {};
  if (p.title !== undefined) {
    const title = str(p.title);
    if (!title) return null;
    patch.title = title;
  }
  if (p.text !== undefined) {
    if (typeof p.text !== "string") return null;
    patch.text = p.text;
  }
  if (p.volume !== undefined) {
    const volume = num(p.volume);
    if (volume === undefined) return null;
    patch.volume = Math.min(1, Math.max(0, volume));
  }
  if (p.transitionOut !== undefined) {
    if (p.transitionOut !== "cut" && p.transitionOut !== "dissolve") return null;
    patch.transitionOut = p.transitionOut;
  }
  if (p.transitionMs !== undefined) {
    const transitionMs = num(p.transitionMs);
    if (transitionMs === undefined) return null;
    patch.transitionMs = transitionMs;
  }
  return Object.keys(patch).length ? patch : null;
}

/** clipIds 数组优先、clipId 单数兜底。 */
function clipIdsOf(p: Record<string, unknown>): string[] {
  if (Array.isArray(p.clipIds)) {
    return p.clipIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  }
  const single = str(p.clipId);
  return single ? [single] : [];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const str = (value: unknown): string | undefined => {
  const text = typeof value === "string" ? value.trim() : "";
  return text || undefined;
};

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** 可选数值字段：缺省 → undefined；提供了但非有限数 → null（调用方整 op 跳过）。 */
const optNum = (p: Record<string, unknown>, key: string): number | undefined | null =>
  p[key] === undefined ? undefined : num(p[key]) ?? null;
