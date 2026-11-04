"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  kindLabel,
  saveAdminCreativeCatalogItem,
  type CreativeCatalogItem,
  type CreativeCatalogKind,
} from "@/lib/zhiying/creative-catalog-api";

const KINDS: CreativeCatalogKind[] = ["workbench_tool", "effect", "camera_move", "style_preset"];

const WORKBENCH_TEMPLATE = {
  promptTemplate: "",
  inputContract: { promptRequired: true, slots: [] },
};

type FormState = {
  id: string;
  kind: CreativeCatalogKind;
  name: string;
  previewUri: string;
  tags: string;
  sortRank: string;
  status: string;
  payload: string;
};

function toForm(item: CreativeCatalogItem | null, defaultKind: CreativeCatalogKind): FormState {
  if (item) {
    return {
      id: item.id,
      kind: item.kind,
      name: item.name,
      previewUri: item.previewUri ?? "",
      tags: item.tags.join(", "),
      sortRank: String(item.sortRank),
      status: item.status,
      payload: JSON.stringify(item.promptPayload ?? {}, null, 2),
    };
  }
  return {
    id: "",
    kind: defaultKind,
    name: "",
    previewUri: "",
    tags: "",
    sortRank: "100",
    status: "active",
    payload: JSON.stringify(defaultKind === "workbench_tool" ? WORKBENCH_TEMPLATE : {}, null, 2),
  };
}

export function CatalogItemDialog({
  open,
  item,
  defaultKind,
  onClose,
  onSaved,
}: {
  open: boolean;
  item: CreativeCatalogItem | null;
  defaultKind: CreativeCatalogKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(toForm(item, defaultKind));
      setError("");
    }
    if (!open) setForm(null);
  }, [open, item, defaultKind]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      setError("名称不能为空。");
      return;
    }
    let promptPayload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(form.payload || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      promptPayload = parsed as Record<string, unknown>;
    } catch {
      setError("promptPayload 必须是 JSON 对象。");
      return;
    }
    const sortRank = Number(form.sortRank);
    setSaving(true);
    setError("");
    try {
      await saveAdminCreativeCatalogItem({
        id: form.id.trim() || undefined,
        kind: form.kind,
        name,
        previewUri: form.previewUri.trim() || undefined,
        promptPayload,
        tags: form.tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
        sortRank: Number.isFinite(sortRank) ? Math.max(0, sortRank) : 100,
        status: form.status,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving && !next) onClose(); }}>
      <DialogContent data-catalog-item-dialog className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? "编辑目录项" : "新建目录项"}</DialogTitle>
        </DialogHeader>
        {form ? (
          <form onSubmit={onSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">类型</span>
                <select
                  value={form.kind}
                  onChange={(event) => setForm({ ...form, kind: event.target.value as CreativeCatalogKind })}
                  className="h-[34px] w-full rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  {KINDS.map((value) => <option key={value} value={value}>{kindLabel(value)}（{value}）</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">ID（留空自动生成）</span>
                <Input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} className="h-[34px]" disabled={Boolean(item)} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">名称</span>
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="h-[34px]" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">预览 URI（色值或资产地址，可空）</span>
                <Input value={form.previewUri} onChange={(event) => setForm({ ...form, previewUri: event.target.value })} className="h-[34px]" />
              </label>
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">标签（逗号分隔）</span>
                <Input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} className="h-[34px]" />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">排序</span>
                <Input type="number" min={0} value={form.sortRank} onChange={(event) => setForm({ ...form, sortRank: event.target.value })} className="h-[34px]" />
              </label>
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">状态</span>
                <select
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value })}
                  className="h-[34px] w-full rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  <option value="active">active</option>
                  <option value="hidden">hidden</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                promptPayload（JSON）
                {form.kind === "workbench_tool" ? (
                  <button
                    type="button"
                    className="font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    onClick={() => setForm({ ...form, payload: JSON.stringify(WORKBENCH_TEMPLATE, null, 2) })}
                  >
                    填入 workbench_tool 模板
                  </button>
                ) : null}
              </span>
              <Textarea
                value={form.payload}
                onChange={(event) => setForm({ ...form, payload: event.target.value })}
                rows={12}
                spellCheck={false}
                className="font-mono text-xs"
                aria-label="promptPayload JSON"
              />
            </label>
            {error ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>取消</Button>
              <Button type="submit" disabled={saving} data-catalog-item-save>
                {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                保存
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
