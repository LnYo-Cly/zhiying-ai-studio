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
import { saveModel, type ModelRow, type ModelSaveBody } from "@/lib/zhiying/admin/model-catalog";

type FormState = {
  displayName: string;
  creditCost: string;
  minModelTier: string;
  contextWindowTokens: string;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
};

function toForm(model: ModelRow): FormState {
  return {
    displayName: model.displayName,
    creditCost: String(model.creditCost ?? 0),
    minModelTier: model.minModelTier ?? "free",
    contextWindowTokens: model.contextWindowTokens == null ? "" : String(model.contextWindowTokens),
    supportsVision: model.supportsVision,
    supportsTools: model.supportsTools,
    enabled: model.enabled,
  };
}

type Props = {
  model: ModelRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

export function ModelEditDialog({ model, open, onOpenChange, onSaved }: Props) {
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && model) {
      setForm(toForm(model));
      setError("");
    }
    if (!open) setForm(null);
  }, [open, model]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!model || !form) return;
    const name = form.displayName.trim();
    if (!name) {
      setError("显示名称不能为空。");
      return;
    }
    const creditCost = Number(form.creditCost);
    if (!Number.isFinite(creditCost) || creditCost < 0) {
      setError("积分须为非负数字。");
      return;
    }
    const ctx = form.contextWindowTokens.trim();
    const contextWindowTokens = ctx === "" ? null : Number(ctx);
    if (contextWindowTokens != null && (!Number.isFinite(contextWindowTokens) || contextWindowTokens <= 0)) {
      setError("上下文窗口须为正整数或留空。");
      return;
    }
    const body: ModelSaveBody = {
      id: model.id,
      modality: model.modality,
      providerInstanceId: model.providerInstanceId,
      protocol: model.protocol,
      displayName: name,
      contextWindowTokens,
      supportsVision: form.supportsVision,
      supportsTools: form.supportsTools,
      enabled: form.enabled,
      metadataJson: model.metadataJson,
      creditCost,
      minModelTier: form.minModelTier.trim() || "free",
    };
    setSaving(true);
    setError("");
    try {
      await saveModel(body);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>编辑模型</DialogTitle>
        </DialogHeader>
        {model && form ? (
          <form onSubmit={onSubmit} className="space-y-3">
            <p className="font-mono text-[11px] text-muted-foreground">{model.id}</p>
            <label className="block">
              <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">显示名称</span>
              <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="h-[34px]" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">积分/次</span>
                <Input type="number" min={0} value={form.creditCost} onChange={(e) => setForm({ ...form, creditCost: e.target.value })} className="h-[34px]" />
              </label>
              <label className="block">
                <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">最低档位</span>
                <Input value={form.minModelTier} onChange={(e) => setForm({ ...form, minModelTier: e.target.value })} className="h-[34px]" placeholder="free" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 flex text-[11px] font-bold text-muted-foreground">上下文窗口 tokens</span>
              <Input type="number" min={1} value={form.contextWindowTokens} onChange={(e) => setForm({ ...form, contextWindowTokens: e.target.value })} className="h-[34px]" placeholder="可选" />
            </label>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.supportsVision} onChange={(e) => setForm({ ...form, supportsVision: e.target.checked })} />
                视觉
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.supportsTools} onChange={(e) => setForm({ ...form, supportsTools: e.target.checked })} />
                工具
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                启用
              </label>
            </div>
            {error ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>取消</Button>
              <Button type="submit" disabled={saving}>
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
