"use client";

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  listSerialTasks,
  verdictEpisodeTask,
  type EpisodeTask,
  type SerialTasks,
} from "@/lib/zhiying/admin/serial-tasks";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive" | "default"> = {
  open: "outline",
  planning: "outline",
  queued: "secondary",
  running: "secondary",
  review: "default",
  done: "default",
  cancelled: "outline",
};

const STATUS_LABEL: Record<string, string> = {
  open: "待开始",
  planning: "分镜中",
  queued: "待生成",
  running: "生成中",
  review: "待验收",
  done: "已完成",
  cancelled: "已取消",
};

export default function AdminSerialTasksPage() {
  const [projectInput, setProjectInput] = useState("");
  const [projectId, setProjectId] = useState("");
  const [serial, setSerial] = useState<SerialTasks | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verdictTarget, setVerdictTarget] = useState<{ episode: EpisodeTask; approved: boolean } | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      setSerial(await listSerialTasks(projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载整季任务失败");
      setSerial(null);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitVerdict() {
    if (!verdictTarget) return;
    setBusyId(verdictTarget.episode.taskId);
    try {
      await verdictEpisodeTask(verdictTarget.episode.taskId, verdictTarget.approved, note.trim() || undefined);
      setVerdictTarget(null);
      setNote("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "验收失败");
    } finally {
      setBusyId(null);
    }
  }

  const episodes = serial?.episodes ?? [];

  const columns: ColumnDef<EpisodeTask>[] = [
    {
      accessorKey: "episodeIndex",
      header: "集",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[220px]">
          <div className="text-xs font-medium">
            EP{row.original.episodeIndex}
            {row.original.episodeTitle ? ` ${row.original.episodeTitle}` : ""}
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.original.taskId}</div>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={STATUS_VARIANT[row.original.status] ?? "outline"}>
          {STATUS_LABEL[row.original.status] ?? row.original.status}
        </Badge>
      ),
    },
    {
      accessorKey: "phase",
      header: "阶段",
      cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.phase}</span>,
    },
    {
      id: "progress",
      header: "镜进度",
      cell: ({ row }) => {
        const progress = row.original.progress;
        return (
          <span className="whitespace-nowrap text-xs tabular-nums">
            {progress.succeeded}/{progress.total} 成功
            {progress.failed > 0 ? <span className="text-destructive"> · {progress.failed} 失败</span> : null}
            {progress.open > 0 ? <span className="text-muted-foreground"> · {progress.open} 未终态</span> : null}
          </span>
        );
      },
    },
    {
      accessorKey: "updatedAtEpochMs",
      header: "更新时间",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {row.original.updatedAtEpochMs ? new Date(row.original.updatedAtEpochMs).toLocaleString("zh-CN") : "—"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "验收",
      cell: ({ row }) => {
        if (row.original.status !== "review") return <span className="text-xs text-muted-foreground">—</span>;
        const busy = busyId === row.original.taskId;
        return (
          <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setNote("");
                setVerdictTarget({ episode: row.original, approved: true });
              }}
            >
              通过
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={busy}
              className="text-destructive hover:text-destructive"
              onClick={() => {
                setNote("");
                setVerdictTarget({ episode: row.original, approved: false });
              }}
            >
              打回
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="整季任务"
        description="按项目聚合的分集进度（episode-task）：集是最小验收单元，镜是最小重试单元。"
      >
        <Button type="button" size="sm" variant="outline" disabled={loading || !projectId} onClick={() => void load()}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </AdminPageHeader>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setProjectId(projectInput.trim());
        }}
      >
        <Input
          value={projectInput}
          onChange={(event) => setProjectInput(event.target.value)}
          placeholder="输入项目 ID（如 ws_xxx）后回车…"
          className="h-9 max-w-sm text-sm"
        />
        <Button type="submit" size="sm" variant="outline">加载</Button>
        {serial ? (
          <span className="text-xs text-muted-foreground">
            {serial.episodeCount} 集 · {serial.doneCount} 已完成
          </span>
        ) : null}
      </form>
      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="mt-3">
        <DataTable
          columns={columns}
          data={episodes}
          loading={loading}
          showSearch
          searchPlaceholder="按集 / 标题 / 状态筛选…"
          emptyMessage={projectId ? "该项目暂无分集任务。" : "先输入项目 ID。"}
          pageSize={20}
          getRowId={(row) => row.taskId}
          renderExpanded={(row) => (
            <div className="space-y-2">
              {row.verdictNote ? (
                <p className="text-xs"><span className="text-muted-foreground">验收备注：</span>{row.verdictNote}</p>
              ) : null}
              <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-[10px] leading-4">
                {JSON.stringify(row.evidence ?? {}, null, 2)}
              </pre>
            </div>
          )}
        />
      </div>
      <Dialog open={verdictTarget != null} onOpenChange={(open) => { if (!open && !busyId) setVerdictTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {verdictTarget?.approved ? "通过" : "打回"} EP{verdictTarget?.episode.episodeIndex}
            </DialogTitle>
          </DialogHeader>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={verdictTarget?.approved ? "备注（可选）…" : "打回原因（回退到分镜，会带给 Agent）…"}
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerdictTarget(null)} disabled={!!busyId}>
              取消
            </Button>
            <Button
              variant={verdictTarget?.approved ? "default" : "destructive"}
              onClick={() => void submitVerdict()}
              disabled={!!busyId}
            >
              {busyId ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              确认{verdictTarget?.approved ? "通过" : "打回"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
