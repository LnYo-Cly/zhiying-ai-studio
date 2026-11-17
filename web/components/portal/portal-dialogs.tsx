"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Eye, EyeOff, LoaderCircle, Mail, Send, X } from "lucide-react";
import { api, loginWithEmail, registerWithEmail, type AuthUser } from "@/lib/auth/auth-client";
import { listOidcProviders, loginPageSsoHref } from "@/lib/auth/oidc-client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { validateAuthForm } from "@/lib/auth/auth-form-validation";
import type { PublishWorkRequest, PublishWorkResponse, ShowcaseWorkType, RecentProject } from "./portal-api";
import { createClientRequestId } from "./portal-api";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// 暗色发布弹窗里的原生 select/textarea 共用样式（无 shadcn 对应原语），与 Input 暗色外观对齐。

type ProjectAsset = { assetId: string; name: string; type: string };

/** 发布弹窗的项目资产清单（AssetController `/api/v1/projects/{id}/assets` 的扁平视图）。 */
async function fetchProjectAssets(projectId: string): Promise<ProjectAsset[]> {
  const value = await api<{ assets?: Array<{ assetId?: string; name?: string; type?: string }> }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/assets`,
  );
  return (value.assets ?? []).filter((a): a is { assetId: string; name: string; type: string } => typeof a.assetId === "string").map((a) => ({ assetId: a.assetId, name: a.name || "未命名资产", type: a.type || "unknown" }));
}

/** 建资产 + 传文件 → 入库后的 assetId（发布直传链路）。 */
async function uploadProjectFile(projectId: string, file: File, type: "video" | "reference_image"): Promise<string> {
  const created = await api<{ assetId?: string }>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`, {
    method: "POST",
    body: { type, name: file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "发布资产" },
  });
  if (!created.assetId) throw new Error("资产创建失败");
  const form = new FormData();
  form.append("file", file);
  await api(`/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(created.assetId)}/files?kind=original`, {
    method: "POST",
    formData: form,
  });
  return created.assetId;
}

const ASSET_TYPE_LABEL: Record<string, string> = {
  character: "角色",
  scene: "场景",
  reference_image: "参考图",
  video: "视频",
  audio: "音频",
  image: "图片",
};

export function LoginGateDialog({ open, onClose, onAuthenticated }: { open: boolean; onClose: () => void; onAuthenticated?: (user: AuthUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  const [ssoProviders, setSsoProviders] = useState(0);
  const [returnTo, setReturnTo] = useState("/");
  const PasswordIcon = showPassword ? EyeOff : Eye;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setReturnTo(`${window.location.pathname}${window.location.search}`);
    listOidcProviders()
      .then((providers) => {
        if (!cancelled) setSsoProviders(providers.length);
      })
      .catch(() => {
        if (!cancelled) setSsoProviders(0);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateAuthForm({ mode, email, password, confirmPassword, agree });
    if (validationError) return setMessage(validationError);
    setState("loading"); setMessage("");
    try {
      if (mode === "login") {
        const session = await loginWithEmail({ email: email.trim(), password });
        toast.add({ title: "登录成功", type: "success", description: `欢迎回来，${session.user.displayName || session.user.email}` });
        onAuthenticated?.(session.user);
        onClose();
      } else {
        await registerWithEmail({ email: email.trim(), password, displayName: displayName.trim() || undefined });
        setState("idle");
        setMessage("验证邮件已发送，请完成邮箱验证后登录。");
      }
    } catch (error) { setState("error"); setMessage(error instanceof Error ? error.message : "登录请求失败，请稍后重试。"); }
  };
  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden rounded-3xl border border-line-soft bg-surface-app p-0 text-ink shadow-pop sm:max-w-md">
        <div className="p-5 sm:p-8">
          <DialogTitle className="sr-only">登录或注册以继续</DialogTitle>
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink/40">账户</p><h2 className="mt-2 text-xl font-semibold">登录或注册以继续</h2></div>
            <button type="button" aria-label="关闭登录层" onClick={onClose} className="grid size-9 place-items-center rounded-xl text-ink-floor transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"><X className="size-4" /></button>
          </div>
          <Tabs value={mode} onValueChange={(next) => { setMode(next as typeof mode); setMessage(""); }} className="mt-6"><TabsList className="grid h-auto grid-cols-2 rounded-xl bg-surface-hover/40 p-1"><TabsTrigger value="login" className="h-9 rounded-lg text-sm data-active:bg-primary data-active:text-primary-foreground text-ink/55 hover:text-ink">登录</TabsTrigger><TabsTrigger value="register" className="h-9 rounded-lg text-sm data-active:bg-primary data-active:text-primary-foreground text-ink/55 hover:text-ink">注册</TabsTrigger></TabsList></Tabs>
          <form className="mt-5 flex flex-col gap-3" onSubmit={submit}>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-muted">邮箱</span><InputGroup className="h-11 rounded-xl border-line-soft bg-surface-hover/40 px-3 focus-within:border-line-strong">
                  <InputGroupAddon align="inline-start" className="pointer-events-none"><Mail className="size-4 text-ink/35" /></InputGroupAddon>
                  <InputGroupInput value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" className="bg-transparent text-sm" placeholder="邮箱地址" />
                </InputGroup></label>
            {mode === "register" ? <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-muted">显示名</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="h-11 w-full rounded-xl border border-line-soft bg-surface-hover/40 px-3 text-sm outline-none focus:border-line-strong" placeholder="创作者名称" /></label> : null}
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-muted">密码</span><InputGroup className="h-11 rounded-xl border-line-soft bg-surface-hover/40 px-3 focus-within:border-line-strong">
                  <InputGroupInput value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} className="bg-transparent text-sm" placeholder="请输入密码" />
                  <InputGroupAddon align="inline-end"><InputGroupButton type="button" size="icon-xs" aria-label={showPassword ? "隐藏密码" : "显示密码"} onClick={() => setShowPassword((value) => !value)} className="text-ink/35 hover:text-ink"><PasswordIcon className="size-4" /></InputGroupButton></InputGroupAddon>
                </InputGroup></label>
            {mode === "register" ? (
              <>
                <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-muted">确认密码</span><input value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} type="password" autoComplete="new-password" className="h-11 w-full rounded-xl border border-line-soft bg-surface-hover/40 px-3 text-sm outline-none focus:border-line-strong" placeholder="再次输入密码" /></label>
                <label className="flex items-start gap-2.5 text-xs leading-5 text-ink/55"><input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" /><span>我已阅读并同意用户协议和隐私政策</span></label>
              </>
            ) : null}
            {message ? <p role={state === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs leading-5 ${state === "error" ? "bg-red-300/[0.08] text-red-700 dark:text-red-100" : "bg-surface-hover/40 text-ink/65"}`}>{state === "error" ? message : <><CheckCircle2 className="mr-1 inline size-3.5" />{message}</>}</p> : null}
            <button type="submit" disabled={state === "loading"} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition-[background-color,opacity,transform] duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-wait disabled:opacity-60">{state === "loading" ? <LoaderCircle className="size-4 animate-spin" /> : null}{state === "loading" ? "处理中…" : mode === "login" ? "登录" : "创建账号"}</button>
          </form>
          {mode === "login" && ssoProviders > 0 ? (
            <div className="mt-5">
              <div className="flex items-center gap-3 text-xs text-ink/45 before:h-px before:flex-1 before:bg-line-soft after:h-px after:flex-1 after:bg-line-soft">或</div>
              <a data-portal-sso-login href={loginPageSsoHref(returnTo)} className="mt-3 flex h-11 w-full items-center justify-center rounded-xl border border-line-soft bg-surface-hover/40 text-sm font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">使用企业 SSO 登录</a>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PublishDialog({
  open,
  authenticated,
  projects,
  submitting,
  result,
  error,
  onClose,
  onRequireLogin,
  onSubmit,
}: {
  open: boolean;
  authenticated: boolean;
  projects: RecentProject[];
  submitting: boolean;
  result: PublishWorkResponse | null;
  error: string | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onSubmit: (request: PublishWorkRequest) => void;
}) {
  const [projectId, setProjectId] = useState("");
  const [workType, setWorkType] = useState<ShowcaseWorkType>("short-film");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [videoAssetId, setVideoAssetId] = useState("");
  const [coverAssetId, setCoverAssetId] = useState("");
  const [visibility, setVisibility] = useState<PublishWorkRequest["processVisibility"]>("private");
  const [formError, setFormError] = useState<string | null>(null);
  const [assets, setAssets] = useState<ProjectAsset[] | null>(null);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [videoUpload, setVideoUpload] = useState<"idle" | "uploading" | "error">("idle");
  const [coverUpload, setCoverUpload] = useState<"idle" | "uploading" | "error">("idle");

  /** 直传：入库 → 刷新清单 → 自动选中；未登录先走登录门。 */
  async function handleUpload(file: File, slot: "video" | "cover") {
    if (!authenticated) return onRequireLogin();
    if (!projectId) return setFormError("请先选择项目再上传。");
    const setType = slot === "video" ? "video" : "reference_image";
    const setState = slot === "video" ? setVideoUpload : setCoverUpload;
    const setTarget = slot === "video" ? setVideoAssetId : setCoverAssetId;
    setState("uploading");
    try {
      const assetId = await uploadProjectFile(projectId, file, setType);
      const list = await fetchProjectAssets(projectId);
      setAssets(list);
      setTarget(assetId);
      setState("idle");
    } catch {
      setState("error");
    }
  }

  useEffect(() => {
    if (!open) return;
    setProjectId((current) => current || projects[0]?.id || "");
    setFormError(null);
  }, [open, projects]);

  // 选中项目后拉资产清单；切换项目清空已选资产，避免跨项目残留。
  useEffect(() => {
    if (!open || !projectId) { setAssets(null); return; }
    let cancelled = false;
    setAssetsLoading(true);
    setAssetsError(null);
    setVideoAssetId("");
    setCoverAssetId("");
    fetchProjectAssets(projectId)
      .then((list) => { if (!cancelled) setAssets(list); })
      .catch(() => { if (!cancelled) setAssetsError("项目资产加载失败，请关闭后重试。"); })
      .finally(() => { if (!cancelled) setAssetsLoading(false); });
    return () => { cancelled = true; };
  }, [open, projectId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!authenticated) return onRequireLogin();
    if (!projectId) return setFormError("请选择一个项目。");
    if (!title.trim() || title.trim().length > 80) return setFormError("标题需要为 1 到 80 个字符。");
    if (description.length > 500) return setFormError("描述不能超过 500 个字符。");
    if (!videoAssetId || !coverAssetId) return setFormError("请为作品选择视频资产和封面资产（来自所选项目的资产库）。");
    setFormError(null);
    onSubmit({ schemaVersion: "1", projectId, workType, title: title.trim(), description: description.trim() || undefined, videoAssetId: videoAssetId.trim(), coverAssetId: coverAssetId.trim(), processVisibility: visibility, clientRequestId: createClientRequestId() });
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden rounded-2xl border border-line-soft bg-surface-popover p-0 text-ink shadow-pop sm:max-w-[980px]">
        <form onSubmit={submit} className="flex max-h-[min(88vh,680px)] flex-col">
          <DialogTitle className="sr-only">发布到作品流</DialogTitle>
          <div className="flex items-start justify-between gap-4 border-b border-line-soft px-5 py-4 sm:px-7"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">作品投稿</p><h2 className="mt-2 text-xl font-semibold text-ink">发布到作品流</h2></div><button type="button" onClick={onClose} aria-label="关闭发布弹层" className="grid size-10 place-items-center rounded-lg text-ink-floor transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]"><X className="size-4" aria-hidden="true" /></button></div>
          <div className="grid gap-5 overflow-y-auto px-5 py-5 sm:grid-cols-2 sm:px-7"><Field label="项目" required><Select value={projectId} onValueChange={(next) => { if (next) setProjectId(next); }} disabled={!projects.length}><SelectTrigger className="h-11 w-full"><SelectValue placeholder={projects.length ? "选择项目" : "暂无可发布项目"} /></SelectTrigger><SelectContent>{projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent></Select></Field><Field label="作品类型"><Select value={workType} onValueChange={(next) => { if (next) setWorkType(next as ShowcaseWorkType); }}><SelectTrigger className="h-11 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="short-film">短片</SelectItem><SelectItem value="canvas">画布</SelectItem><SelectItem value="animation">漫剧</SelectItem><SelectItem value="advertising">广告</SelectItem><SelectItem value="other">其他</SelectItem></SelectContent></Select></Field><Field label="标题" required><Input value={title} onChange={(event) => setTitle(event.target.value.slice(0, 80))} maxLength={80} className="h-11" placeholder="给作品起个名字" /><FieldCount value={title.length} max={80} /></Field><Field label="创作过程"><Select value={visibility} onValueChange={(next) => { if (next) setVisibility(next as PublishWorkRequest["processVisibility"]); }}><SelectTrigger className="h-11 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="private">不公开</SelectItem><SelectItem value="public">公开</SelectItem><SelectItem value="tips">支持 Tips</SelectItem></SelectContent></Select></Field><Field label="描述"><Textarea value={description} onChange={(event) => setDescription(event.target.value.slice(0, 500))} maxLength={500} rows={4} className="min-h-28 resize-y border-line bg-surface-input py-3 text-sm text-ink focus:border-line-strong" placeholder="补充作品背景或创作说明" /><FieldCount value={description.length} max={500} /></Field><div className="flex flex-col gap-3">{assetsError ? <p role="alert" className="rounded-lg border border-red-300/20 bg-red-300/[0.06] px-3 py-2 text-xs text-red-700 dark:text-red-100">{assetsError}</p> : null}<Field label="视频资产" required><Select value={videoAssetId} onValueChange={(next) => { if (next) setVideoAssetId(next); }} disabled={assetsLoading || !assets?.length}><SelectTrigger className="h-11 w-full" aria-label="选择视频资产"><SelectValue placeholder={assetsLoading ? "资产加载中…" : assets?.length ? "选择项目内资产" : "该项目暂无资产"} /></SelectTrigger><SelectContent>{(assets ?? []).map((asset) => <SelectItem key={asset.assetId} value={asset.assetId}>{asset.name}（{ASSET_TYPE_LABEL[asset.type] ?? asset.type}）</SelectItem>)}</SelectContent></Select></Field><label className="block text-sm font-semibold text-ink/75">或上传视频文件<input type="file" accept="video/*" disabled={videoUpload === "uploading"} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void handleUpload(file, "video"); }} className="mt-1.5 block w-full cursor-pointer rounded-lg border border-dashed border-line bg-surface-hover/40 p-2 text-xs font-normal text-ink/55 file:mr-2 file:rounded-md file:border-0 file:bg-surface-hover file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong" />{videoUpload === "uploading" ? <span role="status" className="mt-1 block text-xs font-normal text-ink/55">上传中…</span> : null}{videoUpload === "error" ? <span role="alert" className="mt-1 block text-xs font-normal text-red-600 dark:text-red-200">上传失败，请重试（视频 ≤ 项目限额）。</span> : null}</label><Field label="封面资产" required><Select value={coverAssetId} onValueChange={(next) => { if (next) setCoverAssetId(next); }} disabled={assetsLoading || !assets?.length}><SelectTrigger className="h-11 w-full" aria-label="选择封面资产"><SelectValue placeholder={assetsLoading ? "资产加载中…" : assets?.length ? "选择项目内资产" : "该项目暂无资产"} /></SelectTrigger><SelectContent>{(assets ?? []).map((asset) => <SelectItem key={asset.assetId} value={asset.assetId}>{asset.name}（{ASSET_TYPE_LABEL[asset.type] ?? asset.type}）</SelectItem>)}</SelectContent></Select></Field><label className="block text-sm font-semibold text-ink/75">或上传封面图片<input type="file" accept="image/*" disabled={coverUpload === "uploading"} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void handleUpload(file, "cover"); }} className="mt-1.5 block w-full cursor-pointer rounded-lg border border-dashed border-line bg-surface-hover/40 p-2 text-xs font-normal text-ink/55 file:mr-2 file:rounded-md file:border-0 file:bg-surface-hover file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong" />{coverUpload === "uploading" ? <span role="status" className="mt-1 block text-xs font-normal text-ink/55">上传中…</span> : null}{coverUpload === "error" ? <span role="alert" className="mt-1 block text-xs font-normal text-red-600 dark:text-red-200">上传失败，请重试。</span> : null}</label></div><p className="sm:col-span-2 rounded-lg border border-dashed border-line bg-surface-hover/40 px-3 py-3 text-xs leading-5 text-ink/40">直接上传会入库为项目资产并自动选中；也可从资产库下拉中选择已有资产。</p>{formError || error ? <p className="sm:col-span-2 rounded-lg border border-red-300/20 bg-red-300/[0.06] px-3 py-3 text-sm text-red-700 dark:text-red-100" role="alert">{formError || error}</p> : null}{result ? <p className="sm:col-span-2 rounded-lg border border-line bg-surface-hover/40 px-3 py-3 text-sm text-ink-soft" role="status">{publishStatusLabel(result.status)}{result.error ? `：${result.error.message}` : "。作品流会在服务端状态更新后刷新。"}</p> : null}</div>
          <div className="flex flex-col-reverse gap-2 border-t border-line-soft px-5 py-4 sm:flex-row sm:justify-end sm:px-7"><button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-line-soft px-4 text-sm font-semibold text-ink/65 transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]">取消</button><button type="submit" disabled={submitting} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[background-color,opacity,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-wait disabled:opacity-55">{submitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}{authenticated ? "发布并投稿" : "登录后发布"}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label className="relative block text-sm font-semibold text-ink/75">{label}{required ? <span className="ml-1 text-ink-soft" aria-hidden="true">*</span> : null}{children}</label>;
}

function FieldCount({ value, max }: { value: number; max: number }) {
  return <span className="absolute bottom-2 right-2 text-[10px] font-normal tabular-nums text-ink-floor">{value}/{max}</span>;
}

function publishStatusLabel(status: PublishWorkResponse["status"]) {
  return ({ queued: "已进入发布队列", reviewing: "正在审核", published: "已发布", rejected: "发布被拒绝" })[status];
}
