import { nanoid } from "nanoid";

import type { WorkflowNode, WorkflowNodeId } from "./workflow-types";

/**
 * 批量创作表节点（kind: "batch-table"）的数据模型与纯状态归约。
 * 持久化落在 node.content = { kind: "batch-table", data: <BatchTableData JSON> } ——
 * workflow-types.ts 影策对齐新增 kind 的最小内容分支原样往返批次私有 payload。
 * 真实生成提交不走 generationMode（node-capability-registry 对 batch-table 置 null），
 * 由批次自己的提交通道消费 BATCH_TABLE_INTENT_EVENT 完成：宿主监听把 running 行
 * 各物化一个 image 载体节点，经 quote→submit→工作区轮询回写真实结果。
 */

export const BATCH_TABLE_INTENT_EVENT = "zhiying:batch-table-intent";
export const BATCH_TABLE_DEFAULT_CONCURRENCY = 3;

export type BatchTableRowStatus = "idle" | "queued" | "running" | "succeeded" | "failed";
const ROW_STATUSES: readonly BatchTableRowStatus[] = ["idle", "queued", "running", "succeeded", "failed"];

/** 列类型：reference=参考图列（可绑一路上游输入节点），text=文本列。提示词/输出是行内建字段，不占列。 */
export type BatchTableColumnKind = "reference" | "text";

export interface BatchTableColumn {
  id: string;
  kind: BatchTableColumnKind;
  title: string;
  /** 参考图列绑定的上游节点 id（accepts: text/image）；缺省时按行 cells 取值。 */
  sourceNodeId?: string;
}

/** 行内列格：text 列存 string；reference 列存 string[]（可投递 URL）。 */
export type BatchTableCellValue = string | string[];

export interface BatchTableRowOutput {
  kind?: "image" | "video" | "text";
  /** 可投递 URL（签名地址由 DeliveryImage 续签）。 */
  url?: string;
  assetId?: string;
  text?: string;
}

export interface BatchTableRow {
  id: string;
  /** 行启用开关：停用行不参与运行全部/仅重试失败。 */
  enabled: boolean;
  prompt: string;
  cells: Record<string, BatchTableCellValue>;
  status: BatchTableRowStatus;
  output?: BatchTableRowOutput;
  error?: string;
  /** 真实提交通道回填的 submission id，用于对账。 */
  submissionId?: string;
  /** 行输出载体节点 id：提交通道为每行创建/复用 image 节点承接生成结果。 */
  outputNodeId?: string;
}

export interface BatchTableData {
  columns: BatchTableColumn[];
  rows: BatchTableRow[];
  /** 并发上限：running 行数恒不超过它。 */
  concurrency: number;
}

export function createBatchTableColumn(kind: BatchTableColumnKind, title: string, id = `col_${nanoid(8)}`): BatchTableColumn {
  return { id, kind, title };
}

export function createBatchTableData(init?: Partial<BatchTableData>): BatchTableData {
  return normalizeBatchTableData({
    columns: init?.columns ?? [],
    rows: init?.rows ?? [],
    concurrency: init?.concurrency ?? BATCH_TABLE_DEFAULT_CONCURRENCY,
  });
}

export function normalizeConcurrency(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : BATCH_TABLE_DEFAULT_CONCURRENCY;
  return Math.max(1, n);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeCell(value: unknown): BatchTableCellValue | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  return undefined;
}

function normalizeRow(raw: unknown): BatchTableRow | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const cells: Record<string, BatchTableCellValue> = {};
  if (isRecord(raw.cells)) {
    for (const [key, value] of Object.entries(raw.cells)) {
      const cell = normalizeCell(value);
      if (cell !== undefined) cells[key] = cell;
    }
  }
  const row: BatchTableRow = {
    id: raw.id,
    enabled: raw.enabled !== false,
    prompt: typeof raw.prompt === "string" ? raw.prompt : "",
    cells,
    status: ROW_STATUSES.includes(raw.status as BatchTableRowStatus) ? (raw.status as BatchTableRowStatus) : "idle",
  };
  if (isRecord(raw.output)) {
    const output: BatchTableRowOutput = {};
    if (raw.output.kind === "image" || raw.output.kind === "video" || raw.output.kind === "text") output.kind = raw.output.kind;
    if (typeof raw.output.url === "string") output.url = raw.output.url;
    if (typeof raw.output.assetId === "string") output.assetId = raw.output.assetId;
    if (typeof raw.output.text === "string") output.text = raw.output.text;
    row.output = output;
  }
  if (typeof raw.error === "string") row.error = raw.error;
  if (typeof raw.submissionId === "string") row.submissionId = raw.submissionId;
  if (typeof raw.outputNodeId === "string") row.outputNodeId = raw.outputNodeId;
  return row;
}

function normalizeColumn(raw: unknown): BatchTableColumn | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  if (raw.kind !== "reference" && raw.kind !== "text") return null;
  const column: BatchTableColumn = { id: raw.id, kind: raw.kind, title: typeof raw.title === "string" ? raw.title : "" };
  if (typeof raw.sourceNodeId === "string") column.sourceNodeId = raw.sourceNodeId;
  return column;
}

export function normalizeBatchTableData(raw: unknown): BatchTableData {
  const source = isRecord(raw) ? raw : {};
  return {
    columns: Array.isArray(source.columns) ? source.columns.map(normalizeColumn).filter((c): c is BatchTableColumn => c !== null) : [],
    rows: Array.isArray(source.rows) ? source.rows.map(normalizeRow).filter((r): r is BatchTableRow => r !== null) : [],
    concurrency: normalizeConcurrency(source.concurrency),
  };
}

/** 从节点 content 读出批量表数据；非 batch-table 节点或缺 data 时返回空表。 */
export function readBatchTable(node: WorkflowNode): BatchTableData {
  const content = node.content;
  return normalizeBatchTableData(content && content.kind === "batch-table" ? content.data : undefined);
}

/** 写回用：data 即批次私有 JSON，与 content.kind === "batch-table" 的 data 分支一一对应。 */
export function serializeBatchTable(data: BatchTableData): Record<string, unknown> {
  return data as unknown as Record<string, unknown>;
}

// ---- 行/列结构性编辑（status/output/submissionId 只允许经下方归约函数或提交通道改写）----

export function addBatchTableRow(data: BatchTableData, init?: { id?: string; prompt?: string }): BatchTableData {
  const row: BatchTableRow = { id: init?.id ?? `row_${nanoid(8)}`, enabled: true, prompt: init?.prompt ?? "", cells: {}, status: "idle" };
  return { ...data, rows: [...data.rows, row] };
}

export function updateBatchTableRow(
  data: BatchTableData,
  rowId: string,
  patch: { enabled?: boolean; prompt?: string; cells?: Record<string, BatchTableCellValue> },
): BatchTableData {
  return {
    ...data,
    rows: data.rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
  };
}

export function removeBatchTableRow(data: BatchTableData, rowId: string): BatchTableData {
  return { ...data, rows: data.rows.filter((row) => row.id !== rowId) };
}

export function addBatchTableColumn(data: BatchTableData, column: BatchTableColumn): BatchTableData {
  return data.columns.some((c) => c.id === column.id) ? data : { ...data, columns: [...data.columns, column] };
}

// ---- 批次运行状态归约 ----

/**
 * 运行全部：所有启用且未在 queued/running 的行重新入队（含已完成行的重跑），
 * 再按并发上限晋升。已 running 的行不重复提交。
 */
export function startBatchRun(data: BatchTableData): BatchTableData {
  const rows = data.rows.map((row) =>
    row.enabled && row.status !== "queued" && row.status !== "running"
      ? { ...row, status: "queued" as const, error: undefined }
      : row,
  );
  return promoteQueuedRows({ ...data, rows });
}

/** 将指定启用行重新入队（单行重跑/失败重试共用此归约）；running/queued/succeeded 行不动。 */
export function retryBatchRows(data: BatchTableData, rowIds: readonly string[]): BatchTableData {
  const ids = new Set(rowIds);
  const rows = data.rows.map((row) =>
    ids.has(row.id) && row.enabled && (row.status === "idle" || row.status === "failed")
      ? { ...row, status: "queued" as const, error: undefined }
      : row,
  );
  return promoteQueuedRows({ ...data, rows });
}

/** 仅重试失败项：启用且 failed 的行入队，其余行原样。 */
export function retryFailedRows(data: BatchTableData): BatchTableData {
  return retryBatchRows(data, data.rows.filter((row) => row.status === "failed").map((row) => row.id));
}

/**
 * 取消批次：queued/running 一律落回 idle（取消不是失败，不污染 error），
 * 已完成行原样。在途真实 submission 的中止由提交通道负责——
 * 取消后该行变 idle，迟到的 resolveBatchRow 因状态前置校验被丢弃，不会复活行。
 */
export function cancelBatchRun(data: BatchTableData): BatchTableData {
  return {
    ...data,
    rows: data.rows.map((row) =>
      row.status === "queued" || row.status === "running" ? { ...row, status: "idle" as const } : row,
    ),
  };
}

/** 调度步：按行序把 queued 晋升为 running，直到 running 达到并发上限。 */
export function promoteQueuedRows(data: BatchTableData): BatchTableData {
  const concurrency = normalizeConcurrency(data.concurrency);
  let running = 0;
  for (const row of data.rows) if (row.status === "running") running += 1;
  if (running >= concurrency) return data;
  let changed = false;
  const rows = data.rows.map((row) => {
    if (row.status !== "queued" || running >= concurrency) return row;
    running += 1;
    changed = true;
    return { ...row, status: "running" as const };
  });
  return changed ? { ...data, rows } : data;
}

/** 提交通道回写终态：仅 running 行可落 succeeded/failed，随后自动补位晋升。 */
export function resolveBatchRow(
  data: BatchTableData,
  rowId: string,
  result: { status: "succeeded"; output: BatchTableRowOutput } | { status: "failed"; error: string },
): BatchTableData {
  const rows = data.rows.map((row) => {
    if (row.id !== rowId || row.status !== "running") return row;
    return result.status === "succeeded"
      ? { ...row, status: "succeeded" as const, output: result.output, error: undefined }
      : { ...row, status: "failed" as const, error: result.error };
  });
  return promoteQueuedRows({ ...data, rows });
}

// ---- 进度汇总 ----

export interface BatchTableSummary {
  total: number;
  enabled: number;
  idle: number;
  queued: number;
  running: number;
  succeeded: number;
  failed: number;
  /** 启用行中已到终态的数量（succeeded+failed），进度文案的分子。 */
  done: number;
  /** 仍有 queued/running → 批次进行中。 */
  active: boolean;
  /** 「运行全部」会拾取的行数（启用且未在 queued/running）。 */
  runnable: number;
}

export function summarizeBatch(data: BatchTableData): BatchTableSummary {
  const summary: BatchTableSummary = {
    total: data.rows.length, enabled: 0,
    idle: 0, queued: 0, running: 0, succeeded: 0, failed: 0,
    done: 0, active: false, runnable: 0,
  };
  for (const row of data.rows) {
    summary[row.status] += 1;
    if (!row.enabled) continue;
    summary.enabled += 1;
    if (row.status === "succeeded" || row.status === "failed") summary.done += 1;
    if (row.status === "queued" || row.status === "running") summary.active = true;
    if (row.status !== "queued" && row.status !== "running") summary.runnable += 1;
  }
  return summary;
}

// ---- 画布事件缝 ----

/**
 * 叶子卡与画布宿主的唯一通道（与 zhiying:shot-node-batch 同约定）：
 * update=结构性编辑（宿主把 data 写回 content.data）；run=批次提交
 * （缺省 rowIds=运行全部启用行，给 id=仅重试那些行）；cancel=取消批次。
 * 宿主监听在 use-canvas-event-listeners 挂载（canvas-batch-table-actions）。
 */
export type BatchTableIntent =
  | { type: "update"; data: BatchTableData }
  | { type: "run"; rowIds?: readonly string[] }
  | { type: "cancel" };

export interface BatchTableIntentDetail {
  nodeId: WorkflowNodeId;
  intent: BatchTableIntent;
}

export function dispatchBatchTableIntent(nodeId: WorkflowNodeId, intent: BatchTableIntent): void {
  window.dispatchEvent(new CustomEvent<BatchTableIntentDetail>(BATCH_TABLE_INTENT_EVENT, { detail: { nodeId, intent } }));
}

/** intent → 表数据归约：宿主事件消费者与测试共用同一映射点。 */
export function applyBatchIntent(data: BatchTableData, intent: BatchTableIntent): BatchTableData {
  if (intent.type === "update") return normalizeBatchTableData(intent.data);
  if (intent.type === "run") {
    return intent.rowIds?.length ? retryBatchRows(data, intent.rowIds) : startBatchRun(data);
  }
  return cancelBatchRun(data);
}
