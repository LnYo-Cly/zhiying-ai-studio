/**
 * batch-table 事件消费与真实提交通道（zhiying:batch-table-intent → workflow 写入）。
 *
 * 挂载点：use-canvas-event-listeners，随 workflow 变更重挂；重挂即跑一次对账：
 *  - update/run/cancel intent 经 applyBatchIntent 归约（succeeded 行不重跑、
 *    queued/running 取消落回 idle、迟到回执因 running 前置校验被丢弃）；
 *  - 每个 running 行物化一个 image 载体节点（config.batchSourceNodeId/batchRowId
 *    关联 + row.outputNodeId 回指），经 quoteComposer→submitComposer 真实提交，
 *    applyComposerSubmission 写入 submissionId 后由工作区既有轮询驱动终态；
 *  - 载体终态对账回行：success→row.output、error→row.error、无载体/取消→真实
 *    失败原因。报价或提交失败同样落 failed + banner，绝不静默成功。
 *  - 已有完稿的载体不重复提交（防 D2 派生分叉）：重跑为其换一个新载体节点，
 *    旧产物保留在画布上作为历史。
 */
import type { Dispatch, SetStateAction } from "react";
import { cancelComposerSubmission, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerReference, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import {
  addWorkflowNode,
  getImageContentAssets,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import {
  applyBatchIntent,
  BATCH_TABLE_INTENT_EVENT,
  normalizeBatchTableData,
  readBatchTable,
  resolveBatchRow,
  serializeBatchTable,
  type BatchTableData,
  type BatchTableIntentDetail,
  type BatchTableRow,
  type BatchTableRowOutput,
} from "@/lib/zhiying/batch-table-node";
import { buildComposerDraft, DEFAULT_IMAGE_SETTINGS, DEFAULT_VIDEO_SETTINGS } from "@/components/canvas/node-local-composer-types";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { hasCompletedContent } from "./canvas-result-derivation";

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId"> }) => void;
  pushCanvasSnapshot?: (label?: string) => void;
};

/** 提交在途去重：重挂触发 drive 时防止同一行重复 quote/submit。 */
const inflightRows = new Set<string>();

function makeClientRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `composer_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function withTableData(workflow: WorkflowDocument, nodeId: WorkflowNodeId, data: BatchTableData): WorkflowDocument {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => (node.id === nodeId
      ? { ...node, content: { kind: "batch-table" as const, data: serializeBatchTable(data) } }
      : node)),
  };
}

function writeTableData(args: Args, nodeId: WorkflowNodeId, data: BatchTableData) {
  args.setWorkflow((current) => withTableData(current, nodeId, data));
}

/** 行 → 载体节点：outputNodeId 回指优先，config 关联兜底（老载体自愈）。 */
function findCarrier(workflow: WorkflowDocument, tableNodeId: WorkflowNodeId, row: BatchTableRow): WorkflowNode | undefined {
  if (row.outputNodeId) {
    const byId = workflow.nodes.find((node) => node.id === row.outputNodeId);
    if (byId) return byId;
  }
  return workflow.nodes.find((node) => node.config.batchRowId === row.id && node.config.batchSourceNodeId === tableNodeId);
}

/** 载体缺省创建：复用未终态载体；已有完稿的载体换新（防派生分叉，旧产物保留）。 */
function ensureRowCarrier(workflow: WorkflowDocument, tableNode: WorkflowNode, row: BatchTableRow, rowIndex: number): { workflow: WorkflowDocument; carrierId?: WorkflowNodeId } {
  const existing = findCarrier(workflow, tableNode.id, row);
  if (existing?.kind === "image" && !hasCompletedContent(existing)) return { workflow, carrierId: existing.id };
  const origin = { x: tableNode.box.x + tableNode.box.width + 96, y: tableNode.box.y + rowIndex * 320 };
  const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", tableNode, workflow, origin), {
    title: `${tableNode.title || "批量"} · ${rowIndex + 1}`,
    config: { batchSourceNodeId: tableNode.id, batchRowId: row.id },
  });
  return { workflow: inserted.workflow, carrierId: inserted.nodeId };
}

function carrierOutput(carrier: WorkflowNode): BatchTableRowOutput {
  const content = carrier.content;
  if (content?.kind !== "image") return { kind: "image" };
  const url = content.url || getImageContentAssets(content.urls).find((asset) => asset.url)?.url;
  return { kind: "image", url: url || undefined, assetId: content.assetIds?.[0] };
}

/** 行失败回写：仅 running 行可落（resolveBatchRow 前置校验天然防取消复活）。 */
function failRow(args: Args, tableNodeId: WorkflowNodeId, rowId: string, message: string) {
  args.setWorkflow((current) => {
    const tableNode = current.nodes.find((node) => node.id === tableNodeId);
    if (!tableNode) return current;
    const data = readBatchTable(tableNode);
    if (data.rows.find((row) => row.id === rowId)?.status !== "running") return current;
    return withTableData(current, tableNodeId, resolveBatchRow(data, rowId, { status: "failed", error: message }));
  });
}

/** 行的提交草稿：引用 = 表节点的真实入边（连线即输入），提示词 = 行 prompt。 */
function buildRowDraft(workflow: WorkflowDocument, tableNode: WorkflowNode, carrier: WorkflowNode, row: BatchTableRow): ComposerDraft {
  const nodeMap = new Map(workflow.nodes.map((node) => [node.id, node]));
  const references: ComposerReference[] = getIncomingComposerReferences(tableNode, workflow.edges, nodeMap)
    .map(({ referenceId, sourceNodeId, sourceNodeKind, edgeId, slot, ordinal, assetId }) =>
      ({ referenceId, sourceNodeId, sourceNodeKind, edgeId, slot, ordinal, assetId }));
  const draft = buildComposerDraft({
    node: carrier,
    projectId: workflow.projectId,
    modality: "image",
    prompt: row.prompt,
    references,
    genType: "text-to-video",
    imageSettings: DEFAULT_IMAGE_SETTINGS,
    videoSettings: DEFAULT_VIDEO_SETTINGS,
    advanced: { autoValidateAssets: true, autoLinkReferences: true },
    markOn: false,
    marks: [],
    pickableNodes: [],
    modelIgnoresSize: false,
  });
  return { ...draft, clientRequestId: makeClientRequestId() };
}

/** running 行提交：载体就位 → quote → submit → 载体挂 submissionId（轮询接管）→ 行回填对账字段。 */
async function submitRow(args: Args, tableNode: WorkflowNode, row: BatchTableRow, rowIndex: number) {
  const key = `${tableNode.id}:${row.id}`;
  if (inflightRows.has(key)) return;
  inflightRows.add(key);
  try {
    const ensured = ensureRowCarrier(args.workflow, tableNode, row, rowIndex);
    if (!ensured.carrierId) {
      failRow(args, tableNode.id, row.id, "无法创建行输出节点");
      return;
    }
    const carrierId = ensured.carrierId;
    // 新建载体作为 delta 合进 current（并发行提交不互相覆盖）；复用路径只补行回指。
    const created = ensured.workflow === args.workflow
      ? undefined
      : ensured.workflow.nodes.find((node) => node.id === carrierId);
    args.setWorkflow((current) => {
      const table = current.nodes.find((node) => node.id === tableNode.id);
      if (!table) return current;
      let doc = current;
      if (created && !current.nodes.some((node) => node.id === carrierId)) {
        doc = { ...doc, updatedAt: new Date().toISOString(), nodes: [...doc.nodes, created] };
      }
      const data = readBatchTable(table);
      const rows = data.rows.map((item) => (item.id === row.id ? { ...item, outputNodeId: carrierId } : item));
      return withTableData(doc, tableNode.id, { ...data, rows });
    });
    const carrier = ensured.workflow.nodes.find((node) => node.id === carrierId)!;
    const draft = buildRowDraft(args.workflow, tableNode, carrier, row);
    const quote = await quoteComposer(draft);
    const submission = await submitComposer(quote.quoteId, draft);
    args.setWorkflow((current) => {
      const table = current.nodes.find((node) => node.id === tableNode.id);
      if (!table) return current;
      const data = readBatchTable(table);
      const rows = data.rows.map((item) => (item.id === row.id ? { ...item, submissionId: submission.submissionId, outputNodeId: carrierId } : item));
      return withTableData(current, tableNode.id, { ...data, rows });
    });
    args.applyComposerSubmission(carrierId, submission, row.prompt, { draft });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "提交失败";
    failRow(args, tableNode.id, row.id, message);
    args.setBanner(`批量行提交失败：${message}`);
  } finally {
    inflightRows.delete(key);
  }
}

/**
 * 载体 → 行终态对账（重挂即跑）：success→output、error→error、default→已取消、
 * 载体丢失→真实失败；running 但行缺 submissionId 时从载体补记（刷新自愈）。
 */
function reconcileBatchTables(args: Args) {
  for (const node of args.workflow.nodes) {
    if (node.kind !== "batch-table") continue;
    const data = readBatchTable(node);
    const heals: Array<{ rowId: string; submissionId?: string; outputNodeId?: string }> = [];
    const resolves: Array<{ rowId: string; result: Parameters<typeof resolveBatchRow>[2] }> = [];
    const outputPatches: Array<{ rowId: string; output: BatchTableRowOutput }> = [];
    for (const row of data.rows) {
      const carrier = findCarrier(args.workflow, node.id, row);
      if (row.status === "succeeded") {
        // 已落账行只做 url 后补（载体 url 是异步 hydrate 的）。
        if (!row.output?.url && carrier) {
          const output = carrierOutput(carrier);
          if (output.url || output.assetId) outputPatches.push({ rowId: row.id, output });
        }
        continue;
      }
      if (row.status !== "running") continue;
      const submissionId = carrier?.content?.kind === "image" ? carrier.content.submissionId : undefined;
      if (!row.submissionId) {
        // 行缺 submissionId：载体已有则补记（刷新自愈），否则交给提交通道。
        if (submissionId) heals.push({ rowId: row.id, submissionId, outputNodeId: carrier!.id });
        continue;
      }
      if (!carrier) {
        resolves.push({ rowId: row.id, result: { status: "failed", error: "行输出节点已删除" } });
      } else if (carrier.status === "success") {
        resolves.push({ rowId: row.id, result: { status: "succeeded", output: carrierOutput(carrier) } });
      } else if (carrier.status === "error") {
        resolves.push({ rowId: row.id, result: { status: "failed", error: carrier.errorDetails || "生成失败" } });
      } else if (carrier.status === "default") {
        resolves.push({ rowId: row.id, result: { status: "failed", error: "生成已取消" } });
      }
    }
    if (!heals.length && !resolves.length && !outputPatches.length) continue;
    let next = data;
    for (const heal of heals) {
      next = {
        ...next,
        rows: next.rows.map((item) => (item.id === heal.rowId
          ? { ...item, ...(heal.submissionId ? { submissionId: heal.submissionId } : {}), ...(heal.outputNodeId ? { outputNodeId: heal.outputNodeId } : {}) }
          : item)),
      };
    }
    for (const { rowId, output } of outputPatches) {
      next = {
        ...next,
        rows: next.rows.map((item) => (item.id === rowId ? { ...item, output: { ...item.output, ...output } } : item)),
      };
    }
    for (const { rowId, result } of resolves) next = resolveBatchRow(next, rowId, result);
    writeTableData(args, node.id, next);
  }
}

/** cancel intent：在途 submission 真实取消；行已由 cancelBatchRun 落回 idle。 */
function cancelInFlight(args: Args, tableNode: WorkflowNode, dataBefore: BatchTableData) {
  for (const row of dataBefore.rows) {
    if (!row.submissionId || (row.status !== "running" && row.status !== "queued")) continue;
    const submissionId = row.submissionId;
    const carrier = findCarrier(args.workflow, tableNode.id, row);
    void cancelComposerSubmission(submissionId)
      .then((submission) => {
        if (carrier) args.applyComposerSubmission(carrier.id, submission, row.prompt);
      })
      .catch((error) => args.setBanner(error instanceof Error ? error.message : "取消失败"));
  }
}

/** 驱动步：对账先行，再把 running 且未绑定提交的行推进真实提交（载体有 submissionId 即视为已绑定）。 */
function drive(args: Args) {
  reconcileBatchTables(args);
  for (const node of args.workflow.nodes) {
    if (node.kind !== "batch-table") continue;
    const data = readBatchTable(node);
    data.rows.forEach((row, index) => {
      if (row.status !== "running" || row.submissionId) return;
      const carrier = findCarrier(args.workflow, node.id, row);
      const bound = carrier?.content?.kind === "image" && Boolean(carrier.content.submissionId);
      if (!bound) void submitRow(args, node, row, index);
    });
  }
}

export function attachBatchTableIntentListener(args: Args) {
  // 重挂即对账：刷新/连线/载体终态变化都靠这一步把真实状态落回行。
  drive(args);
  const onIntent = (event: Event) => {
    const detail = (event as CustomEvent<BatchTableIntentDetail>).detail;
    if (!detail?.nodeId || !detail.intent) return;
    const tableNode = args.workflow.nodes.find((node) => node.id === detail.nodeId && node.kind === "batch-table");
    if (!tableNode) return;
    const dataBefore = normalizeBatchTableData(readBatchTable(tableNode));
    args.pushCanvasSnapshot?.();
    const next = applyBatchIntent(dataBefore, detail.intent);
    writeTableData(args, detail.nodeId, next);
    if (detail.intent.type === "cancel") {
      cancelInFlight(args, tableNode, dataBefore);
      return;
    }
    if (detail.intent.type === "run") {
      // 直接推进新 running 行（inflightRows 去重，重挂 drive 不会重复提交）。
      next.rows.forEach((row, index) => {
        if (row.status === "running" && !row.submissionId) void submitRow(args, tableNode, row, index);
      });
    }
  };
  window.addEventListener(BATCH_TABLE_INTENT_EVENT, onIntent);
  return () => window.removeEventListener(BATCH_TABLE_INTENT_EVENT, onIntent);
}
