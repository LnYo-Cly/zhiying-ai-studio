"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  deleteAnnouncement,
  listAnnouncements,
  upsertAnnouncement,
  type AnnouncementRow,
  type AnnouncementSaveBody,
} from "@/lib/zhiying/admin/client";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "../_components/data-table";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { AdminPageHeader } from "../_components/page-header";

type FormState = {
  id: string;
  label: string;
  body: string;
  actionType: "" | "route" | "external";
  actionRef: string;
  expiresAt: string; // datetime-local yyyy-MM-ddTHH:mm or ""
  dismissible: boolean;
  enabled: boolean;
  sortOrder: number;
};

const EMPTY_FORM: FormState = {
  id: "",
  label: "",
  body: "",
  actionType: "",
  actionRef: "",
  expiresAt: "",
  dismissible: true,
  enabled: true,
  sortOrder: 0,
};

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; rows: AnnouncementRow[] };

function fromRow(r: AnnouncementRow): FormState {
  return {
    id: r.id,
    label: r.label,
    body: r.body,
    actionType: r.actionType === "route" || r.actionType === "external" ? r.actionType : "",
    actionRef: r.actionRef ?? "",
    expiresAt: r.expiresAt ? r.expiresAt.slice(0, 16) : "",
    dismissible: r.dismissible,
    enabled: r.enabled,
    sortOrder: r.sortOrder,
  };
}

function toSaveBody(f: FormState): AnnouncementSaveBody {
  const hasAction = f.actionType !== "" && f.actionRef.trim() !== "";
  return {
    id: f.id,
    label: f.label,
    body: f.body,
    actionType: hasAction ? f.actionType : null,
    actionRef: hasAction ? f.actionRef.trim() : null,
    expiresAt: f.expiresAt ? new Date(f.expiresAt).toISOString() : null,
    dismissible: f.dismissible,
    enabled: f.enabled,
    sortOrder: Number(f.sortOrder) || 0,
  };
}

// native select/textarea share these token classes; <Input> covers text/number/datetime inputs
const nativeFieldCls =
  "w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export default function AdminAnnouncementsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    listAnnouncements()
      .then((rows) => setState({ status: "ok", rows }))
      .catch((err: unknown) =>
        setState({ status: "error", message: err instanceof Error ? err.message : "加载公告失败。" }),
      );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const editing = state.status === "ok" ? state.rows.find((r) => r.id === form.id) ?? null : null;

  function closeForm() {
    setShowForm(false);
    setForm(EMPTY_FORM);
    setActionError("");
  }

  function startEdit(row: AnnouncementRow) {
    setForm(fromRow(row));
    setShowForm(true);
    setActionError("");
  }

  function startCreate() {
    setForm(EMPTY_FORM);
    setShowForm(true);
    setActionError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.id.trim() || !form.label.trim() || !form.body.trim()) {
      setActionError("ID、标题、正文不能为空。");
      return;
    }
    if (form.actionType !== "" && !form.actionRef.trim()) {
      setActionError("选择了动作类型时，动作目标不能为空。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      await upsertAnnouncement(toSaveBody(form));
      setShowForm(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setActionError("");
    try {
      await deleteAnnouncement(id);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "删除失败，请重试。");
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  }

  const columns: ColumnDef<AnnouncementRow>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.id}</span>,
    },
    {
      accessorKey: "label",
      header: "标题",
      cell: ({ row }) => (
        <>
          <div className="text-foreground">{row.original.label}</div>
          <div className="mt-0.5 max-w-[280px] truncate text-[11px] text-muted-foreground">{row.original.body}</div>
        </>
      ),
    },
    {
      id: "action",
      header: "动作",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.actionType ? `${row.original.actionType} → ${row.original.actionRef}` : "—"}</span>
      ),
    },
    {
      accessorKey: "sortOrder",
      header: "排序",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.sortOrder}</span>,
    },
    {
      accessorKey: "expiresAt",
      header: "失效",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.expiresAt ? row.original.expiresAt.slice(0, 10) : "—"}</span>,
    },
    {
      accessorKey: "enabled",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={row.original.enabled ? "secondary" : "outline"}>{row.original.enabled ? "启用" : "停用"}</Badge>
      ),
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button variant="ghost" size="icon-xs" onClick={() => startEdit(row.original)} aria-label={`编辑公告 ${row.original.id}`} title="编辑">
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={deletingId === row.original.id}
            onClick={() => setDeleteTarget(row.original.id)}
            className="hover:bg-destructive/10 hover:text-destructive"
            aria-label={`删除公告 ${row.original.id}`}
            title="删除"
          >
            {deletingId === row.original.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="公告" description="管理首页/portal 顶部公告，支持动作跳转与失效时间。">
        <Button onClick={startCreate} size="sm">
          <Plus className="size-3.5" /> 新增公告
        </Button>
      </AdminPageHeader>

      {actionError && !showForm ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />{actionError}
        </div>
      ) : null}

      <Dialog open={showForm} onOpenChange={(v) => { if (submitting) return; if (!v) closeForm(); else setShowForm(true); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "编辑公告" : "新增公告"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="ID">
                <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="例如 spring-launch" disabled={!!editing} className="text-xs" />
              </FormField>
              <FormField label="标题（label）">
                <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="例如 新功能上线" className="text-xs" />
              </FormField>
              <FormField label="正文（body）" full>
                <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="公告正文（最多 500 字）" rows={3} className={`${nativeFieldCls} py-2`} />
              </FormField>
              <FormField label="动作类型">
                <Select value={form.actionType || "none"} onValueChange={(v) => setForm({ ...form, actionType: (v === "none" ? "" : v) as FormState["actionType"] })}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">无</SelectItem>
                    <SelectItem value="route">内部路由</SelectItem>
                    <SelectItem value="external">外部链接</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="动作目标（action ref）">
                <Input value={form.actionRef} onChange={(e) => setForm({ ...form, actionRef: e.target.value })} placeholder={form.actionType === "external" ? "https://…" : "/canvas"} disabled={form.actionType === ""} className="text-xs" />
              </FormField>
              <FormField label="失效时间（可空）">
                <Input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="text-xs [color-scheme:dark]" />
              </FormField>
              <FormField label="排序">
                <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className="text-xs" />
              </FormField>
              <FormField label="可关闭">
                <label className="flex h-8 items-center gap-2 text-xs text-foreground">
                  <input type="checkbox" checked={form.dismissible} onChange={(e) => setForm({ ...form, dismissible: e.target.checked })} className="size-4 accent-foreground" /> 用户可关闭
                </label>
              </FormField>
              <FormField label="启用">
                <label className="flex h-8 items-center gap-2 text-xs text-foreground">
                  <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="size-4 accent-foreground" /> 启用此公告
                </label>
              </FormField>
            </div>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />{actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2 gap-2">
              <Button type="button" variant="outline" onClick={closeForm} disabled={submitting} className="text-xs font-bold">取消</Button>
              <Button type="submit" disabled={submitting} className="text-xs font-bold">
                {submitting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} 保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title="删除公告"
        description={<>确定删除「{deleteTarget}」？此操作不可撤销。</>}
        confirmText="删除"
        destructive
        loading={deletingId === deleteTarget}
        onConfirm={() => { if (deleteTarget) { void handleDelete(deleteTarget); } }}
      />

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={state.status === "ok" ? state.rows : []}
          searchPlaceholder="搜索 ID、标题…"
          loading={state.status === "loading"}
          emptyMessage="暂无公告，点击新增。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={startEdit}
        />
      </div>
    </div>
  );
}

function FormField({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
