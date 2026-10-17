"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  getComposerSubmission,
  listComposerSubmissions,
  type ComposerSubmissionDetail,
  type ComposerSubmissionItem,
} from "@/lib/zhiying/admin/composer-submissions";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

const STATUS_TABS = [
  { value: "all", label: "全部" },
  { value: "queued", label: "排队" },
  { value: "running", label: "运行" },
  { value: "succeeded", label: "成功" },
  { value: "failed", label: "失败" },
  { value: "cancelled", label: "取消" },
] as const;

const MODALITY_OPTIONS = [
  { value: "all", label: "全部模态" },
  { value: "video", label: "video" },
  { value: "image", label: "image" },
  { value: "audio", label: "audio" },
  { value: "music", label: "music" },
];

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive" | "default"> = {
  queued: "outline",
  running: "secondary",
  succeeded: "default",
  failed: "destructive",
  cancelled: "outline",
};

const PAGE_SIZE = 20;

function pretty(value: string | null) {
  if (!value) return "—";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export default function AdminComposerSubmissionsPage() {
  const [rows, setRows] = useState<ComposerSubmissionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<(typeof STATUS_TABS)[number]["value"]>("all");
  const [modality, setModality] = useState("all");
  const [userInput, setUserInput] = useState("");
  const [userId, setUserId] = useState("");
  const [detail, setDetail] = useState<ComposerSubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listComposerSubmissions({
        page,
        pageSize: PAGE_SIZE,
        status: statusTab === "all" ? undefined : statusTab,
        modality: modality === "all" ? undefined : modality,
        userId: userId || undefined,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载 composer 提交失败");
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, statusTab, modality, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetPage(next: () => void) {
    setPage(1);
    next();
  }

  async function openDetail(submissionId: string) {
    setDetailLoading(true);
    setError(null);
    try {
      setDetail(await getComposerSubmission(submissionId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载提交详情失败");
    } finally {
      setDetailLoading(false);
    }
  }

  const columns: ColumnDef<ComposerSubmissionItem>[] = useMemo(
    () => [
      {
        accessorKey: "createdAt",
        header: "提交时间",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {row.original.createdAt ? new Date(row.original.createdAt).toLocaleString("zh-CN") : "—"}
          </span>
        ),
      },
      {
        accessorKey: "submissionId",
        header: "提交",
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[240px]">
            <div className="truncate font-mono text-xs">{row.original.submissionId}</div>
            <div className="truncate text-xs text-muted-foreground">{row.original.userId}</div>
            {row.original.taskId ? (
              <div className="truncate font-mono text-[10px] text-muted-foreground">
                {row.original.taskId}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "modality",
        header: "模态",
        cell: ({ row }) => <span className="text-xs">{row.original.modality}</span>,
      },
      {
        accessorKey: "status",
        header: "状态",
        cell: ({ row }) => (
          <div className="space-y-1">
            <Badge variant={STATUS_VARIANT[row.original.status] ?? "outline"}>
              {row.original.status}
            </Badge>
            <div className="text-[10px] text-muted-foreground tabular-nums">
              {row.original.progress}% · 第 {row.original.attemptCount} 次
            </div>
          </div>
        ),
      },
      {
        accessorKey: "reservedCredits",
        header: "积分",
        cell: ({ row }) => <span className="tabular-nums text-xs">{row.original.reservedCredits}</span>,
      },
      {
        id: "error",
        header: "错误",
        cell: ({ row }) =>
          row.original.errorMessage ? (
            <span
              className="max-w-[200px] truncate text-xs text-destructive"
              title={`${row.original.errorCode ?? ""}: ${row.original.errorMessage}`}
            >
              {row.original.errorMessage}
            </span>
          ) : (
            "—"
          ),
      },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={detailLoading}
              onClick={() => void openDetail(row.original.submissionId)}
            >
              详情
            </Button>
          </div>
        ),
      },
    ],
    [detailLoading],
  );

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="Composer 提交"
        description="画布 Composer 提交审计（composer_submission，跨用户）。只读：查看提交/扣费预留/重试/结果与错误，用于对账与排障。"
      >
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </AdminPageHeader>
      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="mt-3">
        <DataTable
          columns={columns}
          data={rows}
          loading={loading}
          showSearch={false}
          emptyMessage="暂无 composer 提交。"
          pageSize={PAGE_SIZE}
          manual
          page={page}
          pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          total={total}
          onPageChange={(next) => setPage(next)}
          toolbarLeft={
            <div className="flex flex-wrap items-center gap-2">
              <Tabs
                value={statusTab}
                onValueChange={(value) => resetPage(() => setStatusTab(value as typeof statusTab))}
              >
                <TabsList>
                  {STATUS_TABS.map((tab) => (
                    <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Select value={modality} onValueChange={(value) => resetPage(() => setModality(value ?? "all"))}>
                <SelectTrigger className="h-8 w-[120px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODALITY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  resetPage(() => setUserId(userInput.trim()));
                }}
              >
                <Input
                  value={userInput}
                  onChange={(event) => setUserInput(event.target.value)}
                  placeholder="用户 ID…"
                  className="h-8 w-[180px] text-xs"
                />
                <Button type="submit" size="xs" variant="outline">
                  筛选
                </Button>
              </form>
            </div>
          }
        />
      </div>

      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {detail ? `提交 ${detail.submissionId}` : "提交详情"}
            </DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="max-h-[70vh] space-y-3 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                <span className="text-muted-foreground">用户</span>
                <span className="font-mono">{detail.userId}</span>
                <span className="text-muted-foreground">状态 / 模态</span>
                <span>
                  {detail.status} / {detail.modality}
                </span>
                <span className="text-muted-foreground">任务 ID</span>
                <span className="font-mono">{detail.taskId ?? "—"}</span>
                <span className="text-muted-foreground">预留积分 / 进度 / 次数</span>
                <span className="tabular-nums">
                  {detail.reservedCredits} / {detail.progress}% / {detail.attemptCount}
                </span>
                <span className="text-muted-foreground">错误</span>
                <span className="text-destructive">
                  {detail.errorCode ? `${detail.errorCode}: ` : ""}
                  {detail.errorMessage ?? "—"}
                </span>
                <span className="text-muted-foreground">创建 / 更新</span>
                <span>
                  {detail.createdAt ? new Date(detail.createdAt).toLocaleString("zh-CN") : "—"} /{" "}
                  {detail.updatedAt ? new Date(detail.updatedAt).toLocaleString("zh-CN") : "—"}
                </span>
              </div>
              <div>
                <div className="mb-1 font-medium text-muted-foreground">Draft</div>
                <Textarea readOnly value={pretty(detail.draftJson)} className="min-h-[120px] font-mono text-[11px]" />
              </div>
              <div>
                <div className="mb-1 font-medium text-muted-foreground">Result</div>
                <Textarea readOnly value={pretty(detail.resultJson)} className="min-h-[80px] font-mono text-[11px]" />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" /> 加载中…
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
