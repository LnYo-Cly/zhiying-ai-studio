"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Check, CheckCircle2, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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
  const activeRowRef = useRef<string | null>(null);

  useEffect(() => {
    activeRowRef.current = row?.platformCode ?? null;
    setForm(row ? { apiKey: "", baseUrl: row.baseUrl ?? "", enabled: row.enabled } : EMPTY_FORM);
    setTesting(false);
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
    const targetCode = row.platformCode;
    setTesting(true);
    setActionError("");
    setTestResult(null);
    try {
      const result = await testProviderCredential(targetCode, {
        apiKey: form.apiKey.trim() || undefined,
        baseUrl: form.baseUrl.trim() || undefined,
      });
      if (activeRowRef.current !== targetCode) return;
      setTestResult(result);
    } catch (err: unknown) {
      if (activeRowRef.current !== targetCode) return;
      setActionError(err instanceof Error ? err.message : "测试失败，请重试。");
    } finally {
      if (activeRowRef.current === targetCode) setTesting(false);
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
          <div className="flex items-center justify-between border-y border-line-soft/70 py-2.5 text-xs text-ink">
            <span>启用此凭据</span>
            <Switch
              checked={form.enabled}
              onCheckedChange={(checked) => setForm({ ...form, enabled: checked })}
              aria-label="启用此凭据"
            />
          </div>
          {testResult ? (
            <div
              role={testResult.status === "ok" ? "status" : "alert"}
              className={
                testResult.status === "ok"
                  ? "flex items-start gap-2 rounded-lg border border-accent-success/30 bg-accent-success/10 px-3.5 py-3 text-xs text-accent-success"
                  : "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
              }
            >
              {testResult.status === "ok"
                ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                : <AlertCircle className="mt-0.5 size-4 shrink-0" />}
              {testResult.message}
              {testResult.latencyMs > 0 ? `（${testResult.latencyMs}ms）` : ""}
            </div>
          ) : null}
          {actionError ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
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
