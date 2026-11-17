"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertCircle, Check, LoaderCircle } from "lucide-react";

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
import {
  createOidcProviderConfig,
  updateOidcProviderConfig,
  toOidcProviderForm,
  EMPTY_OIDC_PROVIDER,
  type OidcProviderRow,
  type OidcProviderUpsertBody,
} from "@/lib/auth/oidc-admin-client";

export function OidcProviderForm({
  open,
  provider,
  onClose,
  onSaved,
}: {
  open: boolean;
  provider: OidcProviderRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<OidcProviderUpsertBody>(EMPTY_OIDC_PROVIDER);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!open) return;
    setForm(provider ? toOidcProviderForm(provider) : EMPTY_OIDC_PROVIDER);
    setActionError("");
  }, [open, provider]);

  function update<K extends keyof OidcProviderUpsertBody>(key: K, value: OidcProviderUpsertBody[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setActionError("");
    try {
      if (provider) await updateOidcProviderConfig(provider.id, form);
      else await createOidcProviderConfig(form);
      onSaved();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!submitting && !value) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{provider ? "编辑身份提供方" : "新增身份提供方"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="code">
              <Input value={form.code} onChange={(event) => update("code", event.target.value)} placeholder="例如 corp-sso" required />
            </FormField>
            <FormField label="显示名称">
              <Input value={form.displayName} onChange={(event) => update("displayName", event.target.value)} placeholder="例如 企业 SSO" required />
            </FormField>
            <FormField label="issuer">
              <Input value={form.issuer} onChange={(event) => update("issuer", event.target.value)} placeholder="https://idp.example.com" required />
            </FormField>
            <FormField label="clientId">
              <Input value={form.clientId} onChange={(event) => update("clientId", event.target.value)} placeholder="zhiying-web" required />
            </FormField>
            <FormField label="clientSecret">
              <div className="flex items-center gap-2">
                <Input
                  type="password"
                  value={form.clientSecret}
                  onChange={(event) => update("clientSecret", event.target.value)}
                  autoComplete="new-password"
                  placeholder={provider?.clientSecretConfigured ? "已配置，留空保持不变" : "留空表示不修改"}
                />
                {provider?.clientSecretConfigured ? <Badge variant="outline">已配置</Badge> : null}
              </div>
            </FormField>
            <FormField label="scopes">
              <Input value={form.scopes} onChange={(event) => update("scopes", event.target.value)} placeholder="openid email profile" />
            </FormField>
            <FormField label="signingAlgs">
              <Input value={form.signingAlgs} onChange={(event) => update("signingAlgs", event.target.value)} placeholder="RS256" />
            </FormField>
            <FormField label="allowedEmailDomains">
              <Input value={form.allowedEmailDomains} onChange={(event) => update("allowedEmailDomains", event.target.value)} placeholder="example.com,corp.example.com" />
            </FormField>
            <FormField label="enforceForDomains">
              <Input value={form.enforceForDomains} onChange={(event) => update("enforceForDomains", event.target.value)} placeholder="example.com" />
            </FormField>
            <FormField label="emailLinkMode">
              <Select value={form.emailLinkMode} onValueChange={(value) => update("emailLinkMode", value as OidcProviderUpsertBody["emailLinkMode"])}>
                <SelectTrigger aria-label="emailLinkMode" className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">仅手动绑定</SelectItem>
                  <SelectItem value="auto">按邮箱自动合并</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="defaultRole">
              <Select value={form.defaultRole} onValueChange={(value) => update("defaultRole", value as OidcProviderUpsertBody["defaultRole"])}>
                <SelectTrigger aria-label="默认角色" className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">普通用户</SelectItem>
                  <SelectItem value="staff">员工</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>

          <div className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3">
            <CheckRow
              checked={form.autoProvision}
              onChange={(checked) => update("autoProvision", checked)}
              label="自动创建账号（autoProvision）"
              description="打开后，首次通过该提供方登录且邮箱满足校验条件时，会自动创建知影账号；请确认该提供方允许自动建号。"
            />
            <CheckRow
              checked={form.fetchUserinfo}
              onChange={(checked) => update("fetchUserinfo", checked)}
              label="调用 userinfo 补全身份信息"
              description="仅在 ID Token 缺少邮箱等 claim 时打开；会对 IdP 的 userinfo 端点多发一次请求。"
            />
            <CheckRow
              checked={form.enabled}
              onChange={(checked) => update("enabled", checked)}
              label="启用此提供方"
              description="启用后会出现在登录页和门户的 SSO 入口。"
            />
            <p className="text-[11px] leading-5 text-muted-foreground">
              emailLinkMode 选「按邮箱自动合并」时，已存在同邮箱账号会被自动关联；只应在该提供方完全可信时打开，否则可能有账号被接管的风险。
            </p>
            <p className="text-[11px] leading-5 text-muted-foreground">
              enforceForDomains 填写后，这些邮箱域的用户只能通过该提供方登录；密码登录、注册和重置密码都会被拒绝。
            </p>
          </div>

          {actionError ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {actionError}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>取消</Button>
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

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function CheckRow({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <label className="flex items-start gap-2 text-xs text-foreground">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 size-4 accent-foreground" />
      <span>
        <span className="font-medium">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-5 text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}
