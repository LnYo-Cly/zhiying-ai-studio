import type { WorkflowNode } from "./workflow-types";
import type { SceneSection, ScriptNodeContentV2, ScriptShot } from "./workflow-types";

/** Snapshot marker key: the host treats the turn as an opening turn (empty canvas first submit). */
export const OPENING_SNAPSHOT_KEY = "opening";

export function isOpeningCanvas(workflow: { nodes: unknown[] }): boolean {
  return workflow.nodes.length === 0;
}

export function withOpeningMarker(snapshot: Record<string, unknown>): Record<string, unknown> {
  return { ...snapshot, [OPENING_SNAPSHOT_KEY]: true };
}

/**
 * Host instruction prefix for the opening turn. Conditional phrasing on purpose:
 * an empty canvas can also mean "user deleted everything", so plain edits must
 * not be forced into episode flow.
 */
export function buildOpeningInstruction(projectTitle?: string): string {
  const title = projectTitle?.trim() ? `（项目「${projectTitle.trim()}」）` : "";
  return [
    `[host: opening turn${title}] 本轮画布为空。如用户意图是开一集（分镜/漫剧/短剧批量推进）：`,
    "按 plan（分镜）→canvas（落画布）→media（生成）→review（验收）顺序推进；",
    "首批 workspace_propose_ops 必须带 episode{index,title} 声明归属集，同集 request_generation 透传 episodeIndex；",
    "缺关键信息先 ask_user，且提问轮只收答案、不执行节点与生成。",
    "如用户只给一句话需求想做一季/多集（需求直达）：先把需求拆成季 brief（题材/风格/主线/画幅/单集时长）与每集标题+一句话剧情，",
    "再 serial_fan_out（season{title,requirement,plan} + episodes[{index,title,brief}]）一次建出整棵任务树；",
    "建树后立即按当前集开始（propose 大纲/分镜节点→request_generation），不要等用户再催。",
    "如用户只是普通闲聊或小改，按常规流程处理，不必建集。",
  ].join("");
}

export type OpeningSendContext = {
  text: string;
  snapshot: Record<string, unknown>;
  opening: boolean;
};

/** One-call integration for the send path: prefix + marker only on empty-canvas submits. */
export function openingSendContext(
  workflow: { nodes: unknown[] },
  projectTitle: string | undefined,
  text: string,
  snapshot: Record<string, unknown>,
): OpeningSendContext {
  if (!isOpeningCanvas(workflow)) {
    return { text, snapshot, opening: false };
  }
  return {
    text: `${buildOpeningInstruction(projectTitle)}\n\n${text}`,
    snapshot: withOpeningMarker(snapshot),
    opening: true,
  };
}

/* ── Episode plan strip (host-derived, P0 section 4) ── */

export type EpisodePlanPhase = "plan" | "canvas" | "media" | "review";
export type EpisodePlanStatus = "done" | "active" | "pending";

export type EpisodePlanStep = {
  ref: string;
  title: string;
  phase: EpisodePlanPhase;
  status: EpisodePlanStatus;
};

type ScriptShots = { total: number; withMedia: number };

function scriptShots(content: unknown): ScriptShots {
  if (!content || typeof content !== "object") return { total: 0, withMedia: 0 };
  const record = content as Record<string, unknown> & Partial<ScriptNodeContentV2>;
  const scenes: SceneSection[] | undefined = Array.isArray(record.scenes) ? record.scenes : undefined;
  if (scenes) {
    let total = 0;
    let withMedia = 0;
    for (const scene of scenes) {
      for (const shot of scene.shots ?? []) {
        total += 1;
        if (shot.firstFrameNodeId || shot.audioNodeId) withMedia += 1;
      }
    }
    return { total, withMedia };
  }
  // Legacy { shots: ScriptShot[] }: countable, media state unknown.
  const legacy: ScriptShot[] | undefined = Array.isArray(record.shots) ? record.shots : undefined;
  return { total: legacy?.length ?? 0, withMedia: 0 };
}

/**
 * Derives the 4-phase strip from canvas state. Returns null when no script
 * node exists (nothing episode-like to track — the strip stays hidden).
 * Media uses per-shot selection markers (firstFrame/audio); review never
 * auto-completes — the verdict lives in admin.
 */
export function deriveEpisodePlan(nodes: WorkflowNode[]): EpisodePlanStep[] | null {
  const scripts = nodes.filter((node) => node.kind === "script");
  if (scripts.length === 0) return null;
  let shots = 0;
  let withMedia = 0;
  for (const node of scripts) {
    const counted = scriptShots(node.content);
    shots += counted.total;
    withMedia += counted.withMedia;
  }
  const plan: EpisodePlanStatus = "done";
  const canvas: EpisodePlanStatus = shots > 0 ? "done" : "active";
  const media: EpisodePlanStatus =
    shots === 0 ? "pending" : withMedia >= shots ? "done" : "active";
  const review: EpisodePlanStatus = media === "done" ? "active" : "pending";
  return [
    { ref: "plan", title: "分镜", phase: "plan", status: plan },
    { ref: "canvas", title: "落画布", phase: "canvas", status: canvas },
    { ref: "media", title: `生成${shots ? ` ${withMedia}/${shots}` : ""}`, phase: "media", status: media },
    { ref: "review", title: "验收", phase: "review", status: review },
  ];
}
