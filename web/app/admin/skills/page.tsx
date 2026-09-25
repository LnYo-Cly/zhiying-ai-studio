"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";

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
import {
  deleteSkill,
  listSkills,
  saveSkill,
  type SkillRow,
  type SkillSaveBody,
} from "@/lib/zhiying/admin/client";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; skills: SkillRow[] };

type FormState = {
  id: string;
  runtimeName: string;
  displayName: string;
  description: string;
  category: string;
  priceCredits: string;
  sortOrder: string;
  enabled: boolean;
  disableModelInvocation: boolean;
  content: string;
};

const EMPTY_FORM: FormState = {
  id: "",
  runtimeName: "",
  displayName: "",
  description: "",
  category: "",
  priceCredits: "0",
  sortOrder: "0",
  enabled: true,
  disableModelInvocation: false,
  content: "",
};

function toForm(skill: SkillRow): FormState {
  return {
    id: skill.id,
    runtimeName: skill.runtimeName,
    displayName: skill.displayName,
    description: skill.description ?? "",
    category: skill.category ?? "",
    priceCredits: String(skill.priceCredits ?? 0),
    sortOrder: String(skill.sortOrder ?? 0),
    enabled: skill.enabled,
    disableModelInvocation: skill.disableModelInvocation,
    content: skill.content ?? "",
  };
}

function toBody(form: FormState): SkillSaveBody {
  return {
    id: form.id.trim(),
    runtimeName: form.runtimeName.trim(),
    displayName: form.displayName.trim(),
    description: form.description.trim() || null,
    category: form.category.trim() || null,
    priceCredits: Number(form.priceCredits) || 0,
    sortOrder: Number(form.sortOrder) || 0,
    enabled: form.enabled,
    disableModelInvocation: form.disableModelInvocation,
    content: form.content.trim() || null,
  };
}

export default function AdminSkillsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const load = useCallback(() => {
    setState({ status: "loading" });
    listSkills()
      .then((skills) => setState({ status: "ok", skills }))
      .catch((err: unknown) => {
        setState({ status: "error", message: err instanceof Error ? err.message : "加载 Skill 失败。" });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleEnabled(skill: SkillRow) {
    setBusyId(skill.id);
    setActionError("");
    try {
      await saveSkill({
        id: skill.id,
        runtimeName: skill.runtimeName,
        displayName: skill.displayName,
        description: skill.description,
        iconAssetId: skill.iconAssetId,
        category: skill.category,
        priceCredits: skill.priceCredits,
        enabled: !skill.enabled,
        disableModelInvocation: skill.disableModelInvocation,
        sortOrder: skill.sortOrder,
        content: skill.content,
      });
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "切换失败。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (!form.id.trim() || !form.runtimeName.trim() || !form.displayName.trim()) {
      setActionError("ID、runtimeName、显示名必填。");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      await saveSkill(toBody(form));
      setForm(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败。");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteId) return;
    setBusyId(deleteId);
    setActionError("");
    try {
      await deleteSkill(deleteId);
      setDeleteId(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "删除失败。");
    } finally {
      setBusyId(null);
    }
  }

  const columns: ColumnDef<SkillRow>[] = [
    {
      accessorKey: "displayName",
      header: "名称",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[220px]">
          <div className="truncate font-medium">{row.original.displayName}</div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">{row.original.id}</div>
        </div>
      ),
    },
    {
      accessorKey: "runtimeName",
      header: "Runtime",
      cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.runtimeName}</span>,
    },
    {
      accessorKey: "category",
      header: "分类",
      cell: ({ row }) => row.original.category || "—",
    },
    {
      accessorKey: "priceCredits",
      header: "积分",
      cell: ({ row }) => row.original.priceCredits,
    },
    {
      accessorKey: "sortOrder",
      header: "排序",
    },
    {
      id: "flags",
      header: "标记",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.enabled ? <Badge variant="secondary">启用</Badge> : <Badge variant="outline">停用</Badge>}
          {row.original.disableModelInvocation ? <Badge variant="outline">禁模型自调</Badge> : null}
        </div>
      ),
    },
    {
      id: "actions",
      header: "操作",
      enableSorting: false,
      cell: ({ row }) => {
        const skill = row.original;
        const busy = busyId === skill.id;
        return (
          <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
            <Button type="button" size="icon-xs" variant="ghost" disabled={busy} onClick={() => { setActionError(""); setForm(toForm(skill)); }} aria-label={`编辑 ${skill.displayName}`} title="编辑">
              <Pencil className="size-3.5" />
            </Button>
            <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void toggleEnabled(skill)} title={skill.enabled ? "点击停用" : "点击启用"}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              {skill.enabled ? "停用" : "启用"}
            </Button>
            <Button type="button" size="icon-xs" variant="ghost" className="hover:bg-destructive/10 hover:text-destructive" disabled={busy} onClick={() => setDeleteId(skill.id)} aria-label={`删除 ${skill.displayName}`} title="删除">
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        );
      },
    },
  ];

  const data = state.status === "ok" ? state.skills : [];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="Skills"
        description="管理 Agent Skill 目录（门户快捷入口与画布空态卡）。ID/runtimeName 变更需与运行时工具注册一致。"
      >
        <Button type="button" size="sm" onClick={() => { setActionError(""); setForm({ ...EMPTY_FORM }); }}>
          <Plus className="size-3.5" />新建 Skill
        </Button>
      </AdminPageHeader>

      {actionError && !form ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={data}
          searchPlaceholder="搜索 Skill 名称 / ID…"
          loading={state.status === "loading"}
          emptyMessage="暂无 Skill。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={(skill) => { setActionError(""); setForm(toForm(skill)); }}
        />
      </div>

      <Dialog open={!!form} onOpenChange={(open) => { if (!open && !saving) setForm(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form && data.some((skill) => skill.id === form.id) ? "编辑 Skill" : "新建 Skill"}</DialogTitle>
          </DialogHeader>
          {form ? (
            <form className="grid gap-3" onSubmit={(event) => void handleSave(event)}>
              <label className="grid gap-1 text-xs font-medium">ID
                <Input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} required placeholder="skill_xxx" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium">Runtime name
                  <Input value={form.runtimeName} onChange={(event) => setForm({ ...form, runtimeName: event.target.value })} required />
                </label>
                <label className="grid gap-1 text-xs font-medium">显示名
                  <Input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} required />
                </label>
              </div>
              <label className="grid gap-1 text-xs font-medium">描述
                <Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-xs font-medium">分类
                  <Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
                </label>
                <label className="grid gap-1 text-xs font-medium">积分
                  <Input type="number" min={0} value={form.priceCredits} onChange={(event) => setForm({ ...form, priceCredits: event.target.value })} />
                </label>
                <label className="grid gap-1 text-xs font-medium">排序
                  <Input type="number" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} />
                </label>
              </div>
              <label className="grid gap-1 text-xs font-medium">Skill 内容 / 提示
                <textarea
                  value={form.content}
                  onChange={(event) => setForm({ ...form, content: event.target.value })}
                  rows={6}
                  className="min-h-28 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </label>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />启用</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.disableModelInvocation} onChange={(event) => setForm({ ...form, disableModelInvocation: event.target.checked })} />禁止模型自调</label>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" disabled={saving} onClick={() => setForm(null)}>取消</Button>
                <Button type="submit" disabled={saving}>{saving ? <LoaderCircle className="animate-spin" /> : null}保存</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => { if (!open) setDeleteId(null); }}
        title="删除 Skill"
        description="删除后门户快捷入口与空态卡将不再展示该 Skill。运行中会话不受影响。"
        confirmText="删除"
        destructive
        loading={busyId === deleteId}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
