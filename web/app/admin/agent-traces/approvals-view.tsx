"use client";

// 审批决议历史（agent_approval_resolution）：APPROVAL wait 的终态查询面。
// 挂在 Agent Trace 页内的独立视图——按 verdict/session/user/run 过滤。

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  listAgentApprovalResolutions,
  type AgentApprovalResolution,
  type AgentApprovalResolutionPage,
} from "@/lib/zhiying/admin/agent-approval";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CodeBlock, CodeBlockCopyButton } from "@/components/ai-elements/code-block";
import { DataTable } from "../_components/data-table";
import { PendingApprovals } from "./pending-approvals";

const VERDICTS = [
  { value: "", label: "全部" },
  { value: "approved", label: "已批准" },
  { value: "rejected", label: "已拒绝" },
  { value: "cancelled", label: "已取消" },
  { value: "timeout", label: "超时" },
] as const;

const VERDICT_META: Record<string, { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  approved: { label: "已批准", variant: "secondary" },
  rejected: { label: "已拒绝", variant: "outline" },
  cancelled: { label: "已取消", variant: "outline" },
  timeout: { label: "超时", variant: "destructive" },
};

function verdictBadge(verdict: string) {
  const meta = VERDICT_META[verdict] ?? { label: verdict || "—", variant: "outline" as const };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

function opsReceipt(row: AgentApprovalResolution): string {
  const parts: string[] = [];
  if (row.opsApplied !== null) parts.push(`应用 ${row.opsApplied}`);
  if (row.opsSkipped !== null && row.opsSkipped > 0) parts.push(`跳过 ${row.opsSkipped}`);
  return parts.join(" · ");
}

const COLUMNS: ColumnDef<AgentApprovalResolution>[] = [
  {
    accessorKey: "resolvedAt",
    header: "决议时间",
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {new Date(row.original.resolvedAt).toLocaleString("zh-CN")}
      </span>
    ),
  },
  {
    accessorKey: "verdict",
    header: "决议",
    cell: ({ row }) => verdictBadge(row.original.verdict),
  },
  {
    accessorKey: "toolName",
    header: "工具",
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.toolName || "—"}</span>
    ),
  },
  {
    id: "ops",
    header: "Ops 回执",
    cell: ({ row }) => {
      const text = opsReceipt(row.original);
      const skipped = row.original.skippedKinds;
      return (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {text || "—"}
          {skipped.length ? `（${skipped.join(", ")}）` : ""}
        </span>
      );
    },
  },
  {
    accessorKey: "decidedBy",
    header: "决议人",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.decidedBy || "—"}</span>
    ),
  },
  {
    accessorKey: "sessionId",
    header: "Session",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.sessionId}</span>
    ),
  },
  {
    id: "runs",
    header: "Run",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.runId ?? "—"}
        {row.original.resumeRunId ? ` → ${row.original.resumeRunId}` : ""}
      </span>
    ),
  },
];

function DetailSheet({ item, onOpenChange }: {
  item: AgentApprovalResolution | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={!!item} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="truncate font-mono text-sm">
            {item?.toolName ?? "审批决议"} · {item && verdictBadge(item.verdict)}
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-x-4 gap-y-0.5 font-mono text-xs">
            <span>wait {item?.waitId}</span>
            <span>user {item?.userId}</span>
            <span>session {item?.sessionId}</span>
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 font-mono text-xs">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            <span>run {item?.runId ?? "—"}</span>
            <span>resume {item?.resumeRunId ?? "—"}</span>
            <span>task {item?.taskId ?? "—"}</span>
            <span>等待创建于 {item?.waitCreatedAt ? new Date(item.waitCreatedAt).toLocaleString("zh-CN") : "—"}</span>
          </div>
          {item?.note ? <div>note: {item.note}</div> : null}
          {item && (item.opsApplied !== null || item.opsSkipped !== null) ? (
            <div className="text-muted-foreground">
              ops 回执：应用 {item.opsApplied ?? 0} · 跳过 {item.opsSkipped ?? 0}
              {item.skippedKinds.length ? `（${item.skippedKinds.join(", ")}）` : ""}
            </div>
          ) : null}
          {item?.arguments ? (
            <CodeBlock
              code={JSON.stringify(item.arguments, null, 2)}
              language="json"
              className="max-h-72 overflow-auto rounded-md border border-border"
              showLineNumbers={false}
            >
              <CodeBlockCopyButton size="icon-sm" variant="ghost" />
            </CodeBlock>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ApprovalsView() {
  const [verdict, setVerdict] = useState("");
  const [userId, setUserId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [runId, setRunId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<AgentApprovalResolutionPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AgentApprovalResolution | null>(null);

  const load = useCallback(async (nextPage: number, size: number) => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAgentApprovalResolutions({
        userId: userId.trim() || undefined,
        sessionId: sessionId.trim() || undefined,
        runId: runId.trim() || undefined,
        verdict: verdict || undefined,
        page: nextPage,
        pageSize: size,
      });
      setData(result);
      setPage(result.page);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "加载审批决议失败。");
    } finally {
      setLoading(false);
    }
  }, [verdict, userId, sessionId, runId]);

  useEffect(() => {
    void load(1, pageSize);
  }, [verdict, pageSize]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const hasFilter = !!userId || !!sessionId || !!runId || !!verdict;

  return (
    <div>
      <PendingApprovals />
      <DataTable
        columns={COLUMNS}
        data={data?.items ?? []}
        manual
        page={page}
        pageCount={totalPages}
        total={data?.total ?? 0}
        pageSize={pageSize}
        onPageChange={(p, s) => {
          if (s !== pageSize) setPageSize(s);
          void load(p, s);
        }}
        loading={loading && !data}
        showSearch={false}
        emptyMessage={hasFilter ? "无匹配决议，可调整筛选后重试。" : "暂无审批决议（完成一次批准/拒绝后可查）。"}
        error={error && !data ? { message: error } : null}
        onRetry={() => void load(page, pageSize)}
        onRowActivate={(item) => setSelected(item)}
        toolbarLeft={
          <>
            <Tabs value={verdict} onValueChange={setVerdict}>
              <TabsList>
                {VERDICTS.map((v) => (
                  <TabsTrigger key={v.value || "all"} value={v.value}>{v.label}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <form
              onSubmit={(e) => { e.preventDefault(); void load(1, pageSize); }}
              className="flex items-center gap-2"
            >
              <Input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                aria-label="按 userId 筛选" placeholder="userId"
                className="h-8 w-32 font-mono text-xs"
              />
              <Input
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                aria-label="按 sessionId 筛选" placeholder="sessionId"
                className="h-8 w-32 font-mono text-xs"
              />
              <Input
                value={runId}
                onChange={(e) => setRunId(e.target.value)}
                aria-label="按 runId 筛选" placeholder="runId"
                className="h-8 w-32 font-mono text-xs"
              />
              <Button type="submit" size="sm" disabled={loading}>
                {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
                搜索
              </Button>
            </form>
          </>
        }
      />
      {error && data ? <div className="mt-3 text-xs text-destructive">{error}</div> : null}
      <DetailSheet item={selected} onOpenChange={(open) => { if (!open) setSelected(null); }} />
    </div>
  );
}
