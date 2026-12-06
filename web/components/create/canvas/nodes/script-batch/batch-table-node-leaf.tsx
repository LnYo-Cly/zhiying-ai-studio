"use client";

import type { ReactNode } from "react";
import { ImageIcon, Loader2Icon, Play, Plus, RotateCcw, Square, Table } from "lucide-react";

import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import {
  addBatchTableRow,
  dispatchBatchTableIntent,
  readBatchTable,
  summarizeBatch,
  updateBatchTableRow,
  type BatchTableColumn,
  type BatchTableData,
  type BatchTableIntent,
  type BatchTableRow,
  type BatchTableRowOutput,
  type BatchTableRowStatus,
} from "@/lib/zhiying/batch-table-node";

/**
 * 批量创作表（batch-table）卡内叶子预览：行启用/提示词/列格/输出缩略/行状态 +
 * 批次操作条（运行全部、取消、仅重试失败、加行）。全部变更经
 * zhiying:batch-table-intent 事件出卡——update 由宿主写回 content.data，
 * run/cancel 由批次提交通道执行；两者本轮均未接线（登记缺口），本组件不做假运行。
 */

const STATUS_META: Record<BatchTableRowStatus, { label: string; className: string }> = {
  idle: { label: "待命", className: "bg-ink/10 text-ink-muted" },
  queued: { label: "排队", className: "bg-accent-info/15 text-accent-info" },
  running: { label: "运行", className: "bg-accent-info/15 text-accent-info" },
  succeeded: { label: "完成", className: "bg-accent-success/15 text-accent-success" },
  failed: { label: "失败", className: "bg-accent-danger/15 text-accent-danger" },
};

function ToolButton({ title, disabled, onClick, children }: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      className="grid size-6 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40"
      onClick={(event) => { event.stopPropagation(); onClick(); }}
    >
      {children}
    </button>
  );
}

function CellValue({ column, row, projectId }: { column: BatchTableColumn; row: BatchTableRow; projectId?: string }) {
  if (column.sourceNodeId) return <span className="text-[11px] text-ink-floor" title={column.sourceNodeId}>已连输入</span>;
  const value = row.cells[column.id];
  if (column.kind === "reference") {
    const refs = Array.isArray(value) ? value : [];
    if (!refs.length) return <span className="text-ink-floor">—</span>;
    return (
      <span className="flex items-center gap-1">
        {refs.slice(0, 2).map((src) => (
          <DeliveryImage
            key={src}
            src={src}
            projectId={projectId}
            alt=""
            className="size-6 shrink-0 rounded object-cover"
            fallback={<ImageIcon className="size-4 text-ink-floor" />}
          />
        ))}
        {refs.length > 2 ? <span className="text-[11px] tabular-nums text-ink-floor">+{refs.length - 2}</span> : null}
      </span>
    );
  }
  const text = typeof value === "string" ? value : "";
  return text ? <span className="line-clamp-2 leading-4 text-ink-soft">{text}</span> : <span className="text-ink-floor">—</span>;
}

function RowOutput({ output, projectId }: { output?: BatchTableRowOutput; projectId?: string }) {
  if (output?.url) {
    return (
      <DeliveryImage
        src={output.url}
        assetId={output.assetId}
        projectId={projectId}
        alt="输出"
        className="size-8 rounded object-cover"
        fallback={<ImageIcon className="size-4 text-ink-floor" />}
      />
    );
  }
  if (output?.text) return <span className="line-clamp-2 leading-4 text-ink-soft">{output.text}</span>;
  return <span className="text-ink-floor">—</span>;
}

function BatchRow({ row, table, projectId, onEmit, onEmitData }: {
  row: BatchTableRow;
  table: BatchTableData;
  projectId?: string;
  onEmit: (intent: BatchTableIntent) => void;
  onEmitData: (data: BatchTableData) => void;
}) {
  const meta = STATUS_META[row.status];
  return (
    <tr className="border-t border-line-soft/60 align-top transition-colors hover:bg-surface-hover/35" data-batch-row={row.id} data-row-status={row.status}>
      <td className="px-2 py-1.5">
        <input
          type="checkbox"
          aria-label="启用行"
          className="size-3.5 accent-accent-info"
          checked={row.enabled}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onEmitData(updateBatchTableRow(table, row.id, { enabled: event.target.checked }))}
        />
      </td>
      <td className="min-w-0 max-w-40 px-1.5 py-1.5">
        <input
          key={`${row.id}:${row.prompt}`}
          defaultValue={row.prompt}
          placeholder="填写提示词"
          className="w-full rounded bg-transparent px-1 py-0.5 leading-4 text-ink outline-none placeholder:text-ink-floor focus:bg-surface-input focus:ring-1 focus:ring-line-strong"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onBlur={(event) => {
            const value = event.target.value;
            if (value !== row.prompt) onEmitData(updateBatchTableRow(table, row.id, { prompt: value }));
          }}
        />
      </td>
      {table.columns.map((column) => (
        <td key={column.id} className="min-w-0 max-w-24 px-1.5 py-1.5">
          <CellValue column={column} row={row} projectId={projectId} />
        </td>
      ))}
      <td className="px-1.5 py-1.5"><RowOutput output={row.output} projectId={projectId} /></td>
      <td className="px-1.5 py-1.5">
        <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${meta.className}`}>
          {row.status === "running" ? <Loader2Icon className="size-3 animate-spin" aria-hidden="true" /> : null}
          {meta.label}
        </span>
        {row.status === "failed" ? (
          <span className="mt-0.5 flex flex-col items-start gap-0.5">
            <span className="line-clamp-2 text-[11px] leading-4 text-accent-danger" role="alert" title={row.error}>{row.error ?? "未知错误"}</span>
            <button
              type="button"
              className="inline-flex items-center gap-0.5 rounded px-1 text-[11px] font-semibold text-accent-info hover:bg-surface-hover"
              onClick={(event) => { event.stopPropagation(); onEmit({ type: "run", rowIds: [row.id] }); }}
            >
              <RotateCcw className="size-3" aria-hidden="true" />重试
            </button>
          </span>
        ) : null}
      </td>
    </tr>
  );
}

export function BatchTableNodeLeaf({ node, projectId }: WorkflowNodeLeafProps) {
  const table = readBatchTable(node);
  const summary = summarizeBatch(table);
  const emit = (intent: BatchTableIntent) => dispatchBatchTableIntent(node.id, intent);
  const emitData = (data: BatchTableData) => emit({ type: "update", data });

  // 空态：引导连接参考图/文本输入或添加首行（统一空态语法：中性图标 + 引导语 + 尝试项）。
  if (table.rows.length === 0) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-transparent px-5 py-4" data-batch-table-empty>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><Table className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
        <p className="text-center text-xs leading-5 text-ink-muted">连接参考图或文本输入作为列来源，添加行后逐行填写提示词批量生成</p>
        <button
          type="button"
          className="flex min-h-8 items-center gap-2 rounded-lg px-2.5 text-left transition-colors hover:bg-surface-hover"
          onClick={(event) => { event.stopPropagation(); emitData(addBatchTableRow(table)); }}
        >
          <Plus className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="text-xs text-ink">添加首行</span>
        </button>
      </div>
    );
  }

  const failedEnabledIds = table.rows.filter((row) => row.enabled && row.status === "failed").map((row) => row.id);

  return (
    <div className="flex size-full flex-col bg-transparent" data-batch-table>
      <div
        className="flex items-center gap-1.5 border-b border-line-soft px-2.5 py-1.5"
        onPointerDown={(event) => event.stopPropagation()}
        data-batch-table-toolbar
      >
        <Table className="size-3.5 shrink-0 text-ink-floor" aria-hidden="true" />
        <span className="text-[11px] font-semibold tabular-nums text-ink-muted">{summary.done}/{summary.enabled}</span>
        <span className="text-[11px] text-ink-floor">并发 {table.concurrency}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <ToolButton title="运行全部启用行" disabled={summary.runnable === 0} onClick={() => emit({ type: "run" })}>
            <Play className="size-3.5" />
          </ToolButton>
          {summary.active ? (
            <ToolButton title="取消批次" onClick={() => emit({ type: "cancel" })}>
              <Square className="size-3.5" />
            </ToolButton>
          ) : null}
          {failedEnabledIds.length > 0 ? (
            <ToolButton title={`仅重试 ${failedEnabledIds.length} 个失败行`} onClick={() => emit({ type: "run", rowIds: failedEnabledIds })}>
              <RotateCcw className="size-3.5" />
            </ToolButton>
          ) : null}
          <ToolButton title="添加行" onClick={() => emitData(addBatchTableRow(table))}>
            <Plus className="size-3.5" />
          </ToolButton>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="sticky top-0 z-10 border-b border-line-soft bg-[var(--canvas-node-fill)] text-left text-[11px] font-semibold text-ink-floor">
              <th className="w-8 px-2 py-1">启用</th>
              <th className="min-w-24 px-1.5 py-1">提示词</th>
              {table.columns.map((column) => (
                <th key={column.id} className="min-w-14 px-1.5 py-1">
                  <span className="inline-flex items-center gap-1">
                    {column.kind === "reference" ? <ImageIcon className="size-3" aria-hidden="true" /> : null}
                    {column.title}
                  </span>
                </th>
              ))}
              <th className="w-12 px-1.5 py-1">输出</th>
              <th className="w-20 px-1.5 py-1">状态</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <BatchRow key={row.id} row={row} table={table} projectId={projectId} onEmit={emit} onEmitData={emitData} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
