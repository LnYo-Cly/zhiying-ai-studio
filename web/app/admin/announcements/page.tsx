"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, LoaderCircle, Megaphone, Plus, Trash2, X } from "lucide-react";

import {
  deleteAnnouncement,
  listAnnouncements,
  upsertAnnouncement,
  type AnnouncementRow,
  type AnnouncementSaveBody,
} from "@/lib/zhiying/admin/client";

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

  const inputCls = "h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]";

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">公告管理</h1>
          <p className="mt-1 text-xs text-[#858a93]">管理首页/portal 顶部公告，支持动作跳转与失效时间。</p>
        </div>
        {!showForm ? (
          <button type="button" onClick={startCreate} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#f1f1f2] px-3 text-xs font-bold text-[#18191b] transition hover:bg-white">
            <Plus className="size-3.5" /> 新增公告
          </button>
        ) : null}
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />{actionError}
        </div>
      ) : null}

      {showForm ? (
        <form onSubmit={handleSubmit} className="mt-4 rounded-xl border border-[#2a2c30] bg-[#202225] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-black text-[#f1f1f2]">{editing ? "编辑公告" : "新增公告"}</span>
            <button type="button" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); setActionError(""); }} className="grid size-7 place-items-center rounded-md text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white">
              <X className="size-3.5" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="ID">
              <input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="例如 spring-launch" className={inputCls} />
            </FormField>
            <FormField label="标题（label）">
              <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="例如 新功能上线" className={inputCls} />
            </FormField>
            <FormField label="正文（body）" full>
              <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="公告正文（最多 500 字）" rows={3} className="w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 py-2 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]" />
            </FormField>
            <FormField label="动作类型">
              <select value={form.actionType} onChange={(e) => setForm({ ...form, actionType: e.target.value as FormState["actionType"] })} className={inputCls}>
                <option value="">无</option>
                <option value="route">内部路由</option>
                <option value="external">外部链接</option>
              </select>
            </FormField>
            <FormField label="动作目标（action ref）">
              <input value={form.actionRef} onChange={(e) => setForm({ ...form, actionRef: e.target.value })} placeholder={form.actionType === "external" ? "https://…" : "/canvas"} disabled={form.actionType === ""} className={`${inputCls} disabled:opacity-50`} />
            </FormField>
            <FormField label="失效时间（可空）">
              <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={`${inputCls} [color-scheme:dark]`} />
            </FormField>
            <FormField label="排序">
              <input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className={inputCls} />
            </FormField>
            <FormField label="可关闭">
              <label className="flex h-[34px] items-center gap-2 text-xs text-[#c7cad0]">
                <input type="checkbox" checked={form.dismissible} onChange={(e) => setForm({ ...form, dismissible: e.target.checked })} className="size-4 accent-[#7dd3fc]" /> 用户可关闭
              </label>
            </FormField>
            <FormField label="启用">
              <label className="flex h-[34px] items-center gap-2 text-xs text-[#c7cad0]">
                <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="size-4 accent-[#7dd3fc]" /> 启用此公告
              </label>
            </FormField>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={submitting} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#f1f1f2] px-4 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:opacity-60">
              {submitting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} 保存
            </button>
            <button type="button" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); setActionError(""); }} className="inline-flex h-8 items-center rounded-md border border-[#35383e] px-3 text-xs font-bold text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white">取消</button>
          </div>
        </form>
      ) : null}

      <div className="mt-5">
        {state.status === "loading" ? (
          <div className="flex items-center justify-center py-12"><LoaderCircle className="size-5 animate-spin text-[#858a93]" /></div>
        ) : state.status === "error" ? (
          <div className="flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]"><AlertCircle className="mt-0.5 size-4 shrink-0" />{state.message}</div>
        ) : state.rows.length === 0 ? (
          <div className="rounded-lg border border-[#2a2c30] bg-[#202225] py-12 text-center">
            <Megaphone className="mx-auto size-6 text-[#555a63]" />
            <p className="mt-2 text-xs text-[#777c85]">暂无公告，点击右上角新增。</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2a2c30]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2c30] bg-[#202225] text-[#777c85]">
                <tr>
                  <th className="px-3 py-2 font-bold">ID</th>
                  <th className="px-3 py-2 font-bold">标题</th>
                  <th className="px-3 py-2 font-bold">动作</th>
                  <th className="px-3 py-2 font-bold">排序</th>
                  <th className="px-3 py-2 font-bold">失效</th>
                  <th className="px-3 py-2 font-bold">状态</th>
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2c30]">
                {state.rows.map((r) => (
                  <tr key={r.id} className="bg-[#18191b]">
                    <td className="px-3 py-2.5 font-bold text-[#e0e1e4]">{r.id}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-[#c9ccd2]">{r.label}</div>
                      <div className="mt-0.5 max-w-[280px] truncate text-[10px] text-[#777c85]">{r.body}</div>
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">{r.actionType ? `${r.actionType} → ${r.actionRef}` : "—"}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">{r.sortOrder}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">{r.expiresAt ? r.expiresAt.slice(0, 10) : "—"}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.enabled ? "border border-[#1f4a2f] bg-[#15291c] text-[#7ed99a]" : "border border-[#4a4a4a] bg-[#2a2a2a] text-[#858a93]"}`}>
                        {r.enabled ? "启用" : "停用"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => startEdit(r)} className="rounded-md px-2 py-1 text-[11px] font-bold text-[#c7cad0] transition hover:bg-[#2a2c30] hover:text-white">编辑</button>
                        <button type="button" onClick={() => handleDelete(r.id)} disabled={deletingId === r.id} className="grid size-7 place-items-center rounded-md text-[#858a93] transition hover:bg-[#2a1512] hover:text-[#e8a09a] disabled:opacity-40">
                          {deletingId === r.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                        </button>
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
      <span className="mb-1 flex items-center text-[11px] font-bold text-[#858a93]">{label}</span>
      {children}
    </label>
  );
}
