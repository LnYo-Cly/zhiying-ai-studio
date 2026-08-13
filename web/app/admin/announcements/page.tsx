"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, LoaderCircle, Megaphone, Plus, Trash2 } from "lucide-react";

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
import { Skeleton } from "@/components/ui/skeleton";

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
  "w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const TABLE_COLUMNS = ["ID", "标题", "动作", "排序", "失效", "状态"] as const;

export default function AdminAnnouncementsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
    if (!window.confirm(`确定删除公告「${id}」？`)) return;
    setDeletingId(id);
    setActionError("");
    try {
      await deleteAnnouncement(id);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "删除失败，请重试。");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">公告管理</h1>
          <p className="mt-1 text-xs text-muted-foreground">管理首页/portal 顶部公告，支持动作跳转与失效时间。</p>
        </div>
        <Button onClick={startCreate} className="text-xs font-bold">
          <Plus className="size-3.5" /> 新增公告
        </Button>
      </div>

      {actionError && !showForm ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />{actionError}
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
                <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="例如 spring-launch" className="text-xs" />
              </FormField>
              <FormField label="标题（label）">
                <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="例如 新功能上线" className="text-xs" />
              </FormField>
              <FormField label="正文（body）" full>
                <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="公告正文（最多 500 字）" rows={3} className={`${nativeFieldCls} py-2`} />
              </FormField>
              <FormField label="动作类型">
                <select value={form.actionType} onChange={(e) => setForm({ ...form, actionType: e.target.value as FormState["actionType"] })} className={`${nativeFieldCls} h-8`}>
                  <option value="">无</option>
                  <option value="route">内部路由</option>
                  <option value="external">外部链接</option>
                </select>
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
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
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

      <div className="mt-5">
        {state.status === "loading" ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {TABLE_COLUMNS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">{c}</th>
                  ))}
                  <th className="px-3 py-2 text-right font-bold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="bg-background">
                    <td className="px-3 py-2.5"><Skeleton className="h-3.5 w-20" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-3.5 w-32" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-3.5 w-16" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-3.5 w-8" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-3.5 w-16" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-12 rounded-full" /></td>
                    <td className="px-3 py-2.5"><div className="flex justify-end"><Skeleton className="h-5 w-16" /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : state.status === "error" ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />{state.message}
            <Button variant="outline" size="xs" className="ml-auto shrink-0" onClick={load}>重试</Button>
          </div>
        ) : state.rows.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center">
            <Megaphone className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs text-muted-foreground">暂无公告，点击右上角新增。</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {TABLE_COLUMNS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">{c}</th>
                  ))}
                  <th className="px-3 py-2 text-right font-bold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.rows.map((r) => (
                  <tr key={r.id} className="bg-background">
                    <td className="px-3 py-2.5 font-bold text-foreground">{r.id}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-foreground">{r.label}</div>
                      <div className="mt-0.5 max-w-[280px] truncate text-[10px] text-muted-foreground">{r.body}</div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.actionType ? `${r.actionType} → ${r.actionRef}` : "—"}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.sortOrder}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.expiresAt ? r.expiresAt.slice(0, 10) : "—"}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant={r.enabled ? "secondary" : "outline"}>{r.enabled ? "启用" : "停用"}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="xs" onClick={() => startEdit(r)}>编辑</Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={deletingId === r.id}
                          onClick={() => handleDelete(r.id)}
                          className="hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`删除公告 ${r.id}`}
                        >
                          {deletingId === r.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
