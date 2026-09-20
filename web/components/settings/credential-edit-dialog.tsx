"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, LoaderCircle } from "lucide-react";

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
  saveProviderCredential,
  testProviderCredential,
  type ProviderCredentialTestResult,
  type UserProviderCredentialRow,
} from "@/lib/zhiying/settings/client";

type CredentialForm = { apiKey: string; baseUrl: string; enabled: boolean };

const EMPTY_FORM: CredentialForm = { apiKey: "", baseUrl: "", enabled: true };

export function CredentialEditDialog({
  row,
  onClose,
  onSaved,
}: {
  /** null = 关闭；非 null = 编辑该平台凭据 */
  row: UserProviderCredentialRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<CredentialForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [testResult, setTestResult] = useState<ProviderCredentialTestResult | null>(null);

  useEffect(() => {
    setForm(row ? { apiKey: "", baseUrl: row.baseUrl ?? "", enabled: row.enabled } : EMPTY_FORM);
    setActionError("");
    setTestResult(null);
  }, [row]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!row) return;
    if (!row.configured && !form.apiKey.trim()) {
      setActionError("首次配置必须填写 API Key。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      await saveProviderCredential(row.platformCode, {
        apiKey: form.apiKey.trim() || undefined,
        baseUrl: form.baseUrl.trim() || undefined,
        enabled: form.enabled,
      });
      onClose();
      onSaved();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTest() {
    if (!row) return;
    if (!row.configured && !form.apiKey.trim()) {
      setActionError("请先填写 API Key 再测试。");
      return;
    }
    setTesting(true);
    setActionError("");
    setTestResult(null);
    try {
      setTestResult(await testProviderCredential(row.platformCode, {
        apiKey: form.apiKey.trim() || undefined,
        baseUrl: form.baseUrl.trim() || undefined,
      }));
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "测试失败，请重试。");
    } finally {
      setTesting(false);
    }
  }

  return (
    <Dialog open={row !== null} onOpenChange={(v) => { if (!v && !submitting) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>配置 {row?.platformName ?? ""}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold text-ink-muted">
              {row?.configured ? "API Key（留空保持不变）" : "API Key"}
            </span>
            <Input
              type="password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              autoComplete="new-password"
              placeholder={row?.configured ? `已配置 ····${row.secretLast4 ?? ""}` : "请输入 API Key"}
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
          {testResult ? (
            <div
              role="status"
              className={
                testResult.status === "ok"
                  ? "flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-600 dark:text-emerald-400"
                  : "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
              }
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {testResult.message}
              {testResult.latencyMs > 0 ? `（${testResult.latencyMs}ms）` : ""}
            </div>
          ) : null}
          {actionError ? (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {actionError}
            </div>
          ) : null}
          <DialogFooter className="mt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleTest()}
              disabled={submitting || testing}
            >
              {testing ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              测试连接
            </Button>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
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
  );
}
