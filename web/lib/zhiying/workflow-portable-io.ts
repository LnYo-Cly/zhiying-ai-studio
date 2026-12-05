/**
 * 工作流便携包（.zhiying.json）序列化与解析：
 * - 导出复用 serializeWorkflow（清洗 blob/session 标志），并重置瞬态 generating 状态，可选附带世界书；
 * - 导入同时兼容便携包（format: "zhiying-workflow", version: 1）与旧版裸 WorkflowDocument JSON，
 *   复用 parseWorkflow / parseWorldbook 做严格结构校验并重绑目标 projectId。
 */

import {
  migrateWorkflowCanvasLayout,
  parseWorkflow,
  serializeWorkflow,
  type WorkflowDocument,
  type WorkflowNode,
} from "./workflow-model";
import { parseWorldbook, type WorldbookDocument } from "./worldbook-model";

export const PORTABLE_WORKFLOW_FORMAT = "zhiying-workflow" as const;
export const PORTABLE_WORKFLOW_VERSION = 1 as const;

export interface PortableWorkflowBundle {
  format: typeof PORTABLE_WORKFLOW_FORMAT;
  version: typeof PORTABLE_WORKFLOW_VERSION;
  exportedAt: string;
  workflow: WorkflowDocument;
  worldbook?: WorldbookDocument;
}

export type PortableWorkflowImportResult =
  | {
      ok: true;
      workflow: WorkflowDocument;
      worldbook?: WorldbookDocument;
      sourceFormat: "bundle" | "legacy-workflow";
    }
  | {
      ok: false;
      error: string;
    };

function resetTransientNodeStates(nodes: readonly WorkflowNode[]): WorkflowNode[] {
  return nodes.map((node) => (node.status === "generating" ? { ...node, status: "default" } : node));
}

function hasCustomWorldbookContent(worldbook?: WorldbookDocument | null): worldbook is WorldbookDocument {
  if (!worldbook) return false;
  return Boolean(
    worldbook.tone.trim()
      || worldbook.style.trim()
      || worldbook.hardRules.length > 0
      || worldbook.entries.length > 0,
  );
}

/** 判断文件名是否为知影工作流便携包（.zhiying.json）。 */
export function isPortableWorkflowFilename(filename: string): boolean {
  return filename.trim().toLowerCase().endsWith(".zhiying.json");
}

/** 构造安全的下载文件名（统一使用 .zhiying.json 后缀）。 */
export function portableWorkflowFilename(title: string): string {
  const safe = title.trim().replace(/[\\/:*?"<>|]+/gu, "-").replace(/^-+|-+$/gu, "");
  return `${safe || "zhiying-workflow"}.zhiying.json`;
}

/** 将当前画布与可选世界书导出为可分享的便携包 JSON。 */
export function serializePortableWorkflow(
  workflow: WorkflowDocument,
  worldbook?: WorldbookDocument | null,
  now = new Date(),
): string {
  const sanitized = JSON.parse(serializeWorkflow(workflow)) as WorkflowDocument;
  const cleanWorkflow: WorkflowDocument = {
    ...sanitized,
    nodes: resetTransientNodeStates(sanitized.nodes),
  };
  const bundle: PortableWorkflowBundle = {
    format: PORTABLE_WORKFLOW_FORMAT,
    version: PORTABLE_WORKFLOW_VERSION,
    exportedAt: now.toISOString(),
    workflow: cleanWorkflow,
    ...(hasCustomWorldbookContent(worldbook) ? { worldbook } : {}),
  };
  return JSON.stringify(bundle, null, 2);
}

/** 解析并校验导入的工作流 JSON（兼容 .zhiying.json 便携包与旧版裸 WorkflowDocument）。 */
export function parsePortableWorkflow(
  raw: string,
  targetProjectId: string,
  now = new Date(),
): PortableWorkflowImportResult {
  const trimmed = raw.replace(/^\ufeff/u, "").trim();
  if (!trimmed) {
    return { ok: false, error: "导入文件内容为空。" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "文件不是有效的 JSON 格式。" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "工作流 JSON 根节点必须是对象。" };
  }

  const root = parsed as Record<string, unknown>;
  const nowIso = now.toISOString();

  if (root.format === PORTABLE_WORKFLOW_FORMAT) {
    if (root.version !== PORTABLE_WORKFLOW_VERSION) {
      return {
        ok: false,
        error: `不支持的工作流便携包版本（${String(root.version ?? "未知")}），当前支持 v${PORTABLE_WORKFLOW_VERSION}。`,
      };
    }
    const workflow = parseWorkflow(JSON.stringify(root.workflow ?? null));
    if (!workflow) {
      return { ok: false, error: "便携包内的 workflow 字段结构无效或缺失必填字段。" };
    }
    const reboundWorkflow = migrateWorkflowCanvasLayout({
      ...workflow,
      projectId: targetProjectId,
      updatedAt: nowIso,
      nodes: resetTransientNodeStates(workflow.nodes),
    });

    let reboundWorldbook: WorldbookDocument | undefined;
    if (root.worldbook !== undefined && root.worldbook !== null) {
      const wb = parseWorldbook(JSON.stringify(root.worldbook));
      if (!wb) {
        return { ok: false, error: "便携包内的 worldbook 字段结构无效。" };
      }
      reboundWorldbook = { ...wb, projectId: targetProjectId, updatedAt: nowIso };
    }

    return { ok: true, workflow: reboundWorkflow, worldbook: reboundWorldbook, sourceFormat: "bundle" };
  }

  const legacy = parseWorkflow(trimmed);
  if (!legacy) {
    return { ok: false, error: "无法识别为知影工作流文件（支持 .zhiying.json 便携包或导出的工作流 JSON）。" };
  }

  return {
    ok: true,
    workflow: migrateWorkflowCanvasLayout({
      ...legacy,
      projectId: targetProjectId,
      updatedAt: nowIso,
      nodes: resetTransientNodeStates(legacy.nodes),
    }),
    sourceFormat: "legacy-workflow",
  };
}
