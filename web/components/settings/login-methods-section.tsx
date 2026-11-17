"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Link2, LoaderCircle, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/app/admin/_components/confirm-dialog";
import {
  getLoginMethods,
  linkOidcProvider,
  listOidcProviders,
  unlinkExternalAccount,
  type ExternalAccount,
  type LoginMethods,
  type OidcProviderSummary,
} from "@/lib/auth/oidc-client";

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; methods: LoginMethods; providers: OidcProviderSummary[] };

export function LoginMethodsSection({
  linked = false,
  onNavigate = (url) => window.location.assign(url),
}: {
  linked?: boolean;
  onNavigate?: (url: string) => void;
}) {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [actionError, setActionError] = useState("");
  const [bindingCode, setBindingCode] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExternalAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    setState({ status: "loading" });
    Promise.all([getLoginMethods(), listOidcProviders()])
      .then(([methods, providers]) => setState({ status: "ok", methods, providers }))
      .catch((err: unknown) => {
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载登录方式失败。",
        });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleBind(code: string) {
    setBindingCode(code);
    setActionError("");
    try {
      const { authorizeUrl } = await linkOidcProvider(code);
      onNavigate(authorizeUrl);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "发起绑定失败，请重试。");
      setBindingCode(null);
    }
  }

  async function handleUnlink() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      await unlinkExternalAccount(deleteTarget.id);
      setDeleteTarget(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "解除关联失败，请重试。");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section aria-labelledby="login-methods-heading" className="mt-8">
      <div className="flex items-center gap-2">
        <KeyRound className="size-4 text-ink-muted" />
        <h2 id="login-methods-heading" className="text-base font-bold">登录方式</h2>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        管理密码与企业身份提供方的登录方式。至少保留一种可用方式，才能继续访问知影。
      </p>

      {linked ? (
        <div role="status" className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          企业 SSO 已绑定。下次可以直接用该提供方登录知影。
        </div>
      ) : null}

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      {state.status === "loading" ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-line-soft bg-surface-card px-4 py-6 text-xs text-ink-muted">
          <LoaderCircle className="size-4 animate-spin" /> 加载中…
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-6 text-xs text-destructive">
          {state.message}
          <Button variant="outline" size="sm" className="ml-3" onClick={load}>重试</Button>
        </div>
      ) : null}

      {state.status === "ok" ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-line-soft bg-surface-card px-4 py-3.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">密码</span>
              <Badge variant={state.methods.password ? "secondary" : "outline"}>
                {state.methods.password ? "已设置" : "未设置"}
              </Badge>
            </div>
            {!state.methods.password && state.methods.externalAccounts.length > 0 ? (
              <p className="mt-1.5 text-[11px] text-ink-muted">密码由你的组织身份提供方管理。</p>
            ) : null}
          </div>

          <div className="rounded-xl border border-line-soft bg-surface-card px-4 py-3.5">
            <h3 className="text-sm font-bold">已绑定的外部身份</h3>
            {state.methods.externalAccounts.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">尚未绑定任何企业身份提供方。</p>
            ) : (
              <div className="mt-3 space-y-3">
                {state.methods.externalAccounts.map((account) => (
                  <div key={account.id} className="flex items-center gap-3 rounded-lg border border-line-soft px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold">{account.providerName}</span>
                        <Badge variant="outline">已绑定</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        绑定时间：{formatTimestamp(account.linkedAt)} · 最近登录：{account.lastLoginAt ? formatTimestamp(account.lastLoginAt) : "从未"}
                      </p>
                    </div>
                    <Button
                      data-unlink-account={account.id}
                      variant="destructive"
                      size="icon-sm"
                      aria-label={`解除关联 ${account.providerName}`}
                      title="解除关联"
                      disabled={!state.methods.canUnlink || deleting}
                      onClick={() => setDeleteTarget(account)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
                {!state.methods.canUnlink ? (
                  <p className="text-[11px] leading-5 text-ink-muted">
                    当前只有一种可用的登录方式，至少保留一种后才能解除关联。
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {state.providers.length > 0 ? (
            <div className="rounded-xl border border-line-soft bg-surface-card px-4 py-3.5">
              <h3 className="flex items-center gap-2 text-sm font-bold"><Link2 className="size-4 text-ink-muted" />绑定企业 SSO</h3>
              <p className="mt-1.5 text-[11px] text-ink-muted">选择已启用的企业身份提供方，跳转到它完成绑定。</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {state.providers.map((provider) => (
                  <Button
                    key={provider.code}
                    data-bind-provider={provider.code}
                    variant="outline"
                    size="sm"
                    disabled={bindingCode !== null}
                    onClick={() => void handleBind(provider.code)}
                  >
                    {bindingCode === provider.code ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                    绑定 {provider.displayName}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="解除关联"
        description={<>确定解除「{deleteTarget?.providerName}」？解除后将不能用该提供方登录知影。</>}
        confirmText="解除关联"
        destructive
        loading={deleting}
        onConfirm={() => void handleUnlink()}
      />
    </section>
  );
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().slice(0, 16).replace("T", " ");
}
