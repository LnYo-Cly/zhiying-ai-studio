"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, LoaderCircle, RotateCw, X } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import {
  listPublications,
  reviewPublication,
  type AdminPublicationRow,
  type PublicationStatus,
} from "@/lib/zhiying/admin/publications";

const STATUS_LABEL: Record<PublicationStatus, string> = {
  queued: "排队中",
  reviewing: "待审核",
  published: "已发布",
  rejected: "已拒绝",
};

const STATUS_VARIANT: Record<PublicationStatus, "secondary" | "outline" | "destructive" | "default"> = {
  queued: "outline",
  reviewing: "secondary",
  published: "default",
  rejected: "destructive",
};

const WORK_TYPE_LABEL: Record<string, string> = {
  canvas: "画布",
  "short-film": "短片",
  animation: "漫剧",
  advertising: "广告",
  other: "其他",
};

const FILTERS: Array<{ id: string; label: string; status?: PublicationStatus }> = [
  { id: "reviewing", label: "待审核", status: "reviewing" },
  { id: "queued", label: "排队", status: "queued" },
  { id: "published", label: "已发布", status: "published" },
  { id: "rejected", label: "已拒绝", status: "rejected" },
  { id: "all", label: "全部" },
];

export default function AdminPublicationsPage() {
  const [filter, setFilter] = useState("reviewing");
  const [rows, setRows] = useState<AdminPublicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminPublicationRow | null>(null);
  const [rejectMessage, setRejectMessage] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const status = FILTERS.find((item) => item.id === filter)?.status;
      setRows(await listPublications({ status, limit: 100 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载发布单失败");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function approve(row: AdminPublicationRow) {
    setBusyId(row.id);
    setActionError(null);
    try {
      await reviewPublication(row.id, { decision: "approve" });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "通过失败");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmReject() {
    if (!rejectTarget) return;
    const message = rejectMessage.trim();
    if (!message) {
      setActionError("请填写拒绝原因");
      return;
    }
    setBusyId(rejectTarget.id);
    setActionError(null);
    try {
      await reviewPublication(rejectTarget.id, {
        decision: "reject",
        rejectionCode: "admin_rejected",
        rejectionMessage: message,
      });
      setRejectTarget(null);
      setRejectMessage("");
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "拒绝失败");
    } finally {
      setBusyId(null);
    }
  }

  const columns = useMemo<ColumnDef<AdminPublicationRow>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "提交时间",
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-muted-foreground">
            {new Date(row.original.createdAt).toLocaleString("zh-CN")}
          </span>
        ),
      },
      {
        accessorKey: "title",
        header: "作品",
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[240px]">
            <div className="truncate text-sm font-medium">{row.original.title}</div>
            <div className="truncate text-xs text-muted-foreground">
              {WORK_TYPE_LABEL[row.original.workType] ?? row.original.workType}
              {row.original.authorDisplayName ? ` · ${row.original.authorDisplayName}` : ""}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "ownerUserId",
        header: "作者",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">{row.original.ownerUserId}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "状态",
        cell: ({ row }) => {
          const status = row.original.status;
          return <Badge variant={STATUS_VARIANT[status] ?? "outline"}>{STATUS_LABEL[status] ?? status}</Badge>;
        },
      },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => {
          const item = row.original;
          const reviewable = item.status === "queued" || item.status === "reviewing";
          if (!reviewable) {
            return item.rejectionMessage ? (
              <span className="max-w-[180px] truncate text-xs text-muted-foreground" title={item.rejectionMessage}>
                {item.rejectionMessage}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            );
          }
          const busy = busyId === item.id;
          return (
            <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={busy}
                onClick={() => void approve(item)}
              >
                {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                通过
              </Button>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setActionError(null);
                  setRejectMessage("");
                  setRejectTarget(item);
                }}
              >
                <X className="size-3.5" />
                拒绝
              </Button>
            </div>
          );
        },
      },
    ],
    [busyId, load],
  );

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="发布审核" description="审核用户提交的首页作品；通过后进入公开作品流。">
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RotateCw className="size-3.5" />}
          刷新
        </Button>
      </AdminPageHeader>

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      {actionError ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={rows}
          loading={loading}
          emptyMessage="当前筛选下没有发布单。"
          showSearch={false}
          toolbarLeft={
            <Tabs value={filter} onValueChange={setFilter}>
              <TabsList>
                {FILTERS.map((item) => (
                  <TabsTrigger key={item.id} value={item.id} className="text-xs">
                    {item.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          }
        />
      </div>

      <Dialog open={!!rejectTarget} onOpenChange={(open) => { if (!open) setRejectTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>拒绝发布</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            作品「{rejectTarget?.title}」将被标记为已拒绝，不会出现在首页作品流。
          </p>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">拒绝原因</span>
            <Input
              value={rejectMessage}
              onChange={(event) => setRejectMessage(event.target.value.slice(0, 500))}
              placeholder="例如：封面不符合规范 / 内容缺少成片"
              maxLength={500}
            />
          </label>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>取消</Button>
            <Button type="button" variant="destructive" disabled={busyId === rejectTarget?.id} onClick={() => void confirmReject()}>
              {busyId === rejectTarget?.id ? <LoaderCircle className="animate-spin" /> : null}
              确认拒绝
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
