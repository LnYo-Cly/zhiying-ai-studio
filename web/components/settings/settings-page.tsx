"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, KeyRound, LoaderCircle, Trash2 } from "lucide-react";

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
import { ConfirmDialog } from "@/app/admin/_components/confirm-dialog";
import { BillingSection } from "@/components/settings/billing-section";
import {
  deleteProviderCredential,
  listProviderCredentials,
  saveProviderCredential,
  type UserProviderCredentialRow,
} from "@/lib/zhiying/settings/client";

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; rows: UserProviderCredentialRow[] };

type CredentialForm = { apiKey: string; baseUrl: string; enabled: boolean };

const EMPTY_FORM: CredentialForm = { apiKey: "", baseUrl: "", enabled: true };

export function SettingsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<CredentialForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    listProviderCredentials()
      .then((rows) => setState({ status: "ok", rows }))
      .catch((err: unknown) => {
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载凭据列表失败。",
        });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const editingRow =
    state.status === "ok"
      ? state.rows.find((row) => row.platformCode === editingCode) ?? null
      : null;

  function startEdit(row: UserProviderCredentialRow) {
    setEditingCode(row.platformCode);
    setForm({ apiKey: "", baseUrl: row.baseUrl ?? "", enabled: row.enabled });
    setActionError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingCode) return;
    if (!editingRow?.configured && !form.apiKey.trim()) {
      setActionError("首次配置必须填写 API Key。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      await saveProviderCredential(editingCode, {
        apiKey: form.apiKey.trim() || undefined,
        baseUrl: form.baseUrl.trim() || undefined,
        enabled: form.enabled,
      });
      setEditingCode(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(row: UserProviderCredentialRow) {
    setTogglingCode(row.platformCode);
    setActionError("");
    try {
      await saveProviderCredential(row.platformCode, { enabled: !row.enabled });
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "切换状态失败。");
    } finally {
      setTogglingCode(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      await deleteProviderCredential(deleteTarget);
      setDeleteTarget(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "删除失败，请重试。");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-app text-ink">
      <header className="sticky top-0 z-20 flex h-[50px] items-center gap-3 border-b border-line-soft bg-surface-app px-4">
        <Link
          href="/canvas"
          aria-label="返回工作台"
          className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="text-sm font-bold">设置</h1>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <BillingSection />

        <section aria-labelledby="byok-heading">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-ink-muted" />
            <h2 id="byok-heading" className="text-base font-bold">模型凭据（BYOK）</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            为各模型平台配置你自己的 API Key。启用后，该平台下的生成调用将使用你的凭据；未配置的平台继续使用平台默认通道。
          </p>

          {actionError ? (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {actionError}
            </div>
          ) : null}

          <div className="mt-5 space-y-3">
            {state.status === "loading" ? (
              <div className="flex items-center gap-2 rounded-xl border border-line-soft bg-surface-card px-4 py-6 text-xs text-ink-muted">
                <LoaderCircle className="size-4 animate-spin" /> 加载中…
              </div>
            ) : null}
            {state.status === "error" ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-6 text-xs text-destructive">
                {state.message}
                <Button variant="outline" size="sm" className="ml-3" onClick={load}>重试</Button>
              </div>
            ) : null}
            {state.status === "ok"
              ? state.rows.map((row) => (
                  <CredentialRow
                    key={row.platformCode}
                    row={row}
                    toggling={togglingCode === row.platformCode}
                    onEdit={() => startEdit(row)}
                    onToggle={() => void handleToggle(row)}
                    onDelete={() => setDeleteTarget(row.platformCode)}
                  />
                ))
              : null}
          </div>
        </section>
      </main>

      <Dialog open={editingCode !== null} onOpenChange={(v) => { if (!v && !submitting) setEditingCode(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>配置 {editingRow?.platformName ?? editingCode}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-ink-muted">
                {editingRow?.configured ? "API Key（留空保持不变）" : "API Key"}
              </span>
              <Input
                type="password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                autoComplete="new-password"
                placeholder={editingRow?.configured ? `已配置 ····${editingRow.secretLast4 ?? ""}` : "请输入 API Key"}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-ink-muted">Base URL（可选）</span>
              <Input
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                placeholder="留空使用渠道默认地址"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="size-4 accent-foreground"
              />
              启用此凭据
            </label>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => setEditingCode(null)} disabled={submitting}>
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title="删除凭据"
        description={<>确定删除「{deleteTarget}」的 API Key？删除后该平台将回退到平台默认通道。</>}
        confirmText="删除"
        destructive
        loading={deleting}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

function CredentialRow({
  row,
  toggling,
  onEdit,
  onToggle,
  onDelete,
}: {
  row: UserProviderCredentialRow;
  toggling: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line-soft bg-surface-card px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-bold">{row.platformName}</span>
          {row.configured ? (
            <Badge variant={row.enabled ? "secondary" : "outline"}>
              {row.enabled ? "已启用" : "已停用"}
            </Badge>
          ) : (
            <Badge variant="outline">未配置</Badge>
          )}
        </div>
        <p className="mt-1 truncate text-[11px] text-ink-muted">
          {row.configured
            ? `····${row.secretLast4 ?? "????"}${row.baseUrl ? ` · ${row.baseUrl}` : ""}`
            : "使用平台默认通道"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {row.configured ? (
          <Button variant="ghost" size="sm" onClick={onToggle} disabled={toggling}>
            {toggling ? <LoaderCircle className="size-3.5 animate-spin" /> : row.enabled ? "停用" : "启用"}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={onEdit}>
          {row.configured ? "编辑" : "配置"}
        </Button>
        {row.configured ? (
          <Button variant="destructive" size="icon-sm" onClick={onDelete} aria-label={`删除 ${row.platformName} 凭据`}>
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
