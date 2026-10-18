/**
 * Canvas launch params: homepage toolbar → /canvas query contract (B0 → B1-b prep).
 * Keep parse/normalize here; full draft generation stays out of this layer.
 */

import type { WorkflowDocument } from "./workflow-model";

export type LaunchModel = "auto" | "agnes";
export type LaunchRatio = "9:16" | "16:9" | "1:1";
export type LaunchDuration = "auto" | "5" | "10";

export type CanvasLaunchInput = {
  prompt?: string | null;
  /** 官方示例流程 id（如 image-assets:character-portrait）；有值时画布铺对应模板而非通用视频初稿。 */
  flow?: string | null;
  model?: string | null;
  ratio?: string | null;
  duration?: string | null;
  projectId?: string | null;
  sessionId?: string | null;
  readonly?: string | null;
  /** 显式新建（?new=1）：跳过裸 /canvas 续接/挑选，直接创建新项目。 */
  new?: string | null;
  /** P2 分享链接 token（持链者兑换 viewer 成员）。 */
  share?: string | null;
};

export type CanvasLaunchParams = {
  prompt: string;
  flow: string | null;
  model: LaunchModel;
  ratio: LaunchRatio;
  duration: LaunchDuration;
  projectId: string | null;
  sessionId: string | null;
  hasPrompt: boolean;
  /** 只读模式（画廊"查看创作过程"）：锁编辑入口，仅可浏览/平移/缩放。 */
  readOnly: boolean;
  /** 显式新建：用户点了明确的「新建」入口，续接/挑选不得吞掉该意图。 */
  forceNew: boolean;
  /** P2 分享链接 token（持链者兑换 viewer 成员）。 */
  share: string | null;
  /** 内存夹具文档（/canvas-perf 压测页直填，URL 无此入参）：非空时直接作为画布种子，
   *  不经 localStorage/远端读写，也不连协作 WS。 */
  localFixture: WorkflowDocument | null;
  /** 本次会话刚创建的项目（URL 无此入参，CreateFlow 注入）：工作区行由首次 PUT 惰性创建，
   *  首屏不必发注定 404 的 GET /workspace。 */
  freshProject?: boolean;
};

export const DEFAULT_LAUNCH_MODEL: LaunchModel = "auto";
export const DEFAULT_LAUNCH_RATIO: LaunchRatio = "9:16";
export const DEFAULT_LAUNCH_DURATION: LaunchDuration = "auto";

const LAUNCH_MODELS = new Set<string>(["auto", "agnes"]);
const LAUNCH_RATIOS = new Set<string>(["9:16", "16:9", "1:1"]);
const LAUNCH_DURATIONS = new Set<string>(["auto", "5", "10"]);

export function parseCanvasLaunchParams(input: CanvasLaunchInput = {}): CanvasLaunchParams {
  const prompt = String(input.prompt ?? "").trim();
  const flow = String(input.flow ?? "").trim();
  return {
    prompt,
    flow: flow || null,
    model: normalizeLaunchModel(input.model),
    ratio: normalizeLaunchRatio(input.ratio),
    duration: normalizeLaunchDuration(input.duration),
    projectId: normalizeProjectId(input.projectId),
    sessionId: normalizeProjectId(input.sessionId),
    hasPrompt: prompt.length > 0,
    readOnly: isTruthyFlag(input.readonly),
    forceNew: isTruthyFlag(input.new),
    share: typeof input.share === "string" && input.share ? input.share : null,
    localFixture: null,
  };
}

function isTruthyFlag(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

export function normalizeLaunchModel(value?: string | null): LaunchModel {
  const raw = String(value ?? "").trim().toLowerCase();
  return LAUNCH_MODELS.has(raw) ? (raw as LaunchModel) : DEFAULT_LAUNCH_MODEL;
}

export function normalizeLaunchRatio(value?: string | null): LaunchRatio {
  const raw = String(value ?? "").trim();
  return LAUNCH_RATIOS.has(raw) ? (raw as LaunchRatio) : DEFAULT_LAUNCH_RATIO;
}

export function normalizeLaunchDuration(value?: string | null): LaunchDuration {
  const raw = String(value ?? "").trim().toLowerCase();
  if (LAUNCH_DURATIONS.has(raw)) return raw as LaunchDuration;
  // tolerate "5s" / "10s"
  const stripped = raw.replace(/s$/u, "");
  return LAUNCH_DURATIONS.has(stripped) ? (stripped as LaunchDuration) : DEFAULT_LAUNCH_DURATION;
}

function normalizeProjectId(value?: string | null): string | null {
  const raw = String(value ?? "").trim();
  return raw.length > 0 ? raw : null;
}

export function formatLaunchBanner(params: CanvasLaunchParams): string {
  if (params.readOnly) return "只读模式 · 此为他人作品的创作过程展示，不可编辑";
  if (!params.hasPrompt) return "";
  const modelLabel = params.model === "auto" ? "自动模型" : params.model;
  const durationLabel = params.duration === "auto" ? "自动时长" : `约 ${params.duration}s`;
  return `启动参数 · ${modelLabel} · ${params.ratio} · ${durationLabel}`;
}

export function formatLaunchAgentNote(params: CanvasLaunchParams): string {
  if (!params.hasPrompt) return "";
  const modelLabel = params.model === "auto" ? "自动模型" : params.model;
  const durationLabel = params.duration === "auto" ? "自动时长" : `约 ${params.duration}s`;
  return `已从首页带入启动参数：${modelLabel} · ${params.ratio} · ${durationLabel}。画布保持空白，提示词已交由 Agent 处理。`;
}

/** Lightly stamp launch knobs onto seed shot/script config without schema churn. */
export function stampLaunchParamsOnWorkflow(
  workflow: WorkflowDocument,
  params: CanvasLaunchParams,
): WorkflowDocument {
  const projectId = params.projectId ?? workflow.projectId;
  if (!params.hasPrompt) {
    return projectId === workflow.projectId ? workflow : { ...workflow, projectId };
  }

  const durationSeconds = params.duration === "auto" ? null : Number(params.duration);

  return {
    ...workflow,
    projectId,
    nodes: workflow.nodes.map((node) => {
      if (node.kind === "script") {
        return {
          ...node,
          config: {
            ...node.config,
            modelPreference: params.model,
            ratio: params.ratio,
            ...(durationSeconds != null ? { targetSeconds: durationSeconds } : {}),
          },
        };
      }
      return node;
    }),
  };
}
