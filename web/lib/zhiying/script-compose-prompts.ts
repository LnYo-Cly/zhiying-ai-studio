/**
 * G17 AI 合成提示词 client：POST /api/v1/script/compose-prompts
 * 一次请求全镜由后端撰写完整图像生成提示词；>12 镜自动分批并行（Promise.all）。
 * 后端按镜号（number）对齐返回；本层负责 shotId ↔ number 映射。
 */

import { api } from "@/lib/auth/auth-client";
import type { ScriptNodeContentV2, StoryboardShot } from "./workflow-types";

/** 单批镜头数上限（后端约束；超出由本层拆批并行）。 */
export const COMPOSE_PROMPTS_BATCH_SIZE = 12;

export type ComposePromptsShot = Pick<StoryboardShot,
  "id" | "number" | "shotSize" | "cameraAngle" | "cameraMove" | "focalLength"
  | "visual" | "lighting" | "performance" | "dialogue" | "sfx" | "durationSeconds"
>;

interface ComposeBatchRequest {
  projectId?: string;
  modelId?: string;
  styleContext?: string;
  sceneHeading?: string;
  shots: Array<Omit<ComposePromptsShot, "id">>;
}

async function composeBatch(batch: ComposePromptsShot[], projectId?: string, opts?: { styleContext?: string; sceneHeading?: string; modelId?: string }) {
  const body: ComposeBatchRequest = {
    projectId,
    modelId: opts?.modelId,
    styleContext: opts?.styleContext,
    sceneHeading: opts?.sceneHeading,
    shots: batch.map(({ id: _id, ...shot }) => shot),
  };
  const res = await api<{ prompts: Array<{ number: number; prompt: string }> }>("/api/v1/script/compose-prompts", { method: "POST", body });
  return new Map(res.prompts.map((p) => [p.number, p.prompt ?? ""]));
}

/**
 * 全镜合成：>12 镜自动分批并行；返回 Map<shotId, prompt>（后端缺镜/解析失败兜底 prompt=""）。
 * projectId 预留（生成计费/归属校验接入时后端消费）。
 */
export async function composeShotPrompts(
  projectId: string | undefined,
  shots: ComposePromptsShot[],
  opts?: { styleContext?: string; sceneHeading?: string; modelId?: string },
): Promise<Map<string, string>> {
  const batches = chunk(shots, COMPOSE_PROMPTS_BATCH_SIZE);
  const maps = await Promise.all(batches.map((batch) => composeBatch(batch, projectId, opts)));
  const byNumber = new Map(maps.flatMap((m) => [...m]));
  return new Map(shots.map((s) => [s.id, byNumber.get(s.number) ?? ""]));
}

/** 纯函数：数组按批大小切分（空数组 → []）。 */
export function chunk<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * 纯函数（G17）：styleRef 节点标题 + 世界书风格句 → styleContext。
 * 标题由调用方解析（panel 有 referenceOptions；styleTitle 传入时才使用 styleRefNodeId 语义），
 * 两者都空返回 ""（后端按无风格语境处理）。放在本文件（compose 链路的风格语境单一出口）。
 */
export function buildStyleContext(
  content: Pick<ScriptNodeContentV2, "styleRefNodeId">,
  worldbookStyle?: string,
  styleTitle?: string,
): string {
  return [styleTitle?.trim(), worldbookStyle?.trim()].filter(Boolean).join("；");
}
