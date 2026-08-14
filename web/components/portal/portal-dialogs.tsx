"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Send, X } from "lucide-react";
import { loginWithEmail, registerWithEmail, type AuthUser } from "@/lib/auth/auth-client";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { validateAuthForm } from "@/lib/auth/auth-form-validation";
import type { PublishWorkRequest, PublishWorkResponse, ShowcaseWorkType, RecentProject } from "./portal-api";
import { createClientRequestId } from "./portal-api";

// 暗色发布弹窗里的原生 select/textarea 共用样式（无 shadcn 对应原语），与 Input 暗色外观对齐。
const formControl = "w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-white outline-none transition-colors focus:border-white/40";

export function LoginGateDialog({ open, returnTo, onClose, onAuthenticated }: { open: boolean; returnTo?: string; onClose: () => void; onAuthenticated?: (user: AuthUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  const PasswordIcon = showPassword ? EyeOff : Eye;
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
      <DialogContent showCloseButton={false} className="grid gap-0 overflow-hidden rounded-3xl border border-white/10 bg-[#171717] p-0 text-white shadow-[0_24px_80px_rgba(0,0,0,.6)] sm:max-w-[760px] md:grid-cols-[0.85fr_1.15fr]">
        <div className="hidden flex-col justify-between bg-[linear-gradient(145deg,#202020,#101010)] p-8 md:flex"><div><div className="grid size-10 place-items-center rounded-xl bg-white text-[#171717]"><LockKeyhole className="size-5" /></div><h2 className="mt-6 text-2xl font-semibold tracking-[-0.04em]">欢迎使用知影</h2><p className="mt-2 text-sm leading-6 text-white/50">登录或注册以继续。</p></div><p className="text-xs leading-5 text-white/35">你的项目、资产和 Agent 会话都保存在自己的创作空间。</p></div>
        <div className="p-5 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/40">账户</p><h2 className="mt-2 text-xl font-semibold">登录或注册以继续</h2></div>
            <button type="button" aria-label="关闭登录层" onClick={onClose} className="grid size-9 place-items-center rounded-xl text-white/50 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"><X className="size-4" /></button>
          </div>
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-white/[0.06] p-1"><button type="button" aria-pressed={mode === "login"} onClick={() => { setMode("login"); setMessage(""); }} className={`h-9 rounded-lg text-sm transition-colors ${mode === "login" ? "bg-white text-[#171717]" : "text-white/55 hover:text-white"}`}>登录</button><button type="button" aria-pressed={mode === "register"} onClick={() => { setMode("register"); setMessage(""); }} className={`h-9 rounded-lg text-sm transition-colors ${mode === "register" ? "bg-white text-[#171717]" : "text-white/55 hover:text-white"}`}>注册</button></div>
          <form className="mt-5 space-y-3" onSubmit={submit}>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-white/60">邮箱</span><span className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 focus-within:border-white/30"><Mail className="size-4 text-white/35" /><input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" placeholder="邮箱地址" /></span></label>
            {mode === "register" ? <label className="block"><span className="mb-1.5 block text-xs font-semibold text-white/60">显示名</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm outline-none focus:border-white/30" placeholder="创作者名称" /></label> : null}
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-white/60">密码</span><span className="flex h-11 items-center rounded-xl border border-white/10 bg-white/[0.04] px-3 focus-within:border-white/30"><input value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" placeholder="请输入密码" /><button type="button" aria-label={showPassword ? "隐藏密码" : "显示密码"} onClick={() => setShowPassword((value) => !value)} className="grid size-8 place-items-center text-white/35 hover:text-white"><PasswordIcon className="size-4" /></button></span></label>
            {mode === "register" ? (
              <>
                <label className="block"><span className="mb-1.5 block text-xs font-semibold text-white/60">确认密码</span><input value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} type="password" autoComplete="new-password" className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm outline-none focus:border-white/30" placeholder="再次输入密码" /></label>
                <label className="flex items-start gap-2.5 text-xs leading-5 text-white/55"><input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} className="mt-0.5 size-4 accent-white" /><span>我已阅读并同意用户协议和隐私政策</span></label>
              </>
            ) : null}
            {message ? <p role={state === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs leading-5 ${state === "error" ? "bg-red-300/[0.08] text-red-100" : "bg-white/[0.06] text-white/65"}`}>{state === "error" ? message : <><CheckCircle2 className="mr-1 inline size-3.5" />{message}</>}</p> : null}
            <button type="submit" disabled={state === "loading"} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-[#171717] transition-[background-color,opacity,transform] duration-150 hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96] disabled:cursor-wait disabled:opacity-60">{state === "loading" ? <LoaderCircle className="size-4 animate-spin" /> : null}{state === "loading" ? "处理中…" : mode === "login" ? "登录" : "创建账号"}</button>
          </form>
          <Link href={`/login?returnTo=${encodeURIComponent(returnTo ?? "/")}`} onClick={onClose} className="mt-4 block text-center text-xs text-white/40 underline underline-offset-4 hover:text-white/70">打开完整登录页</Link>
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

  useEffect(() => {
    if (!open) return;
    setProjectId((current) => current || projects[0]?.id || "");
    setFormError(null);
  }, [open, projects]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!authenticated) return onRequireLogin();
    if (!projectId) return setFormError("请选择一个项目。");
    if (!title.trim() || title.trim().length > 80) return setFormError("标题需要为 1 到 80 个字符。");
    if (description.length > 500) return setFormError("描述不能超过 500 个字符。");
    if (!videoAssetId.trim() || !coverAssetId.trim()) return setFormError("发布需要已入库的视频资产 ID 和封面资产 ID；文件上传接入后再开放提交。");
    setFormError(null);
    onSubmit({ schemaVersion: "1", projectId, workType, title: title.trim(), description: description.trim() || undefined, videoAssetId: videoAssetId.trim(), coverAssetId: coverAssetId.trim(), processVisibility: visibility, clientRequestId: createClientRequestId() });
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden rounded-2xl border border-white/10 bg-[#1a1a1a] p-0 text-white shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:max-w-[980px]">
        <form onSubmit={submit} className="flex max-h-[min(88vh,680px)] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4 sm:px-7"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">作品投稿</p><h2 className="mt-2 text-xl font-semibold text-white">发布到作品流</h2></div><button type="button" onClick={onClose} aria-label="关闭发布弹层" className="grid size-10 place-items-center rounded-lg text-white/45 transition-[background-color,color,transform] duration-150 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]"><X className="size-4" aria-hidden="true" /></button></div>
          <div className="grid gap-5 overflow-y-auto px-5 py-5 sm:grid-cols-2 sm:px-7"><Field label="项目" required><select value={projectId} onChange={(event) => setProjectId(event.target.value)} className={`${formControl} h-11`} disabled={!projects.length}><option value="" className="bg-[#1a1a1a]">{projects.length ? "选择项目" : "暂无可发布项目"}</option>{projects.map((project) => <option key={project.id} value={project.id} className="bg-[#1a1a1a]">{project.name}</option>)}</select></Field><Field label="作品类型"><select value={workType} onChange={(event) => setWorkType(event.target.value as ShowcaseWorkType)} className={`${formControl} h-11`}><option value="short-film" className="bg-[#1a1a1a]">短片</option><option value="canvas" className="bg-[#1a1a1a]">画布</option><option value="animation" className="bg-[#1a1a1a]">漫剧</option><option value="advertising" className="bg-[#1a1a1a]">广告</option><option value="other" className="bg-[#1a1a1a]">其他</option></select></Field><Field label="标题" required><Input value={title} onChange={(event) => setTitle(event.target.value.slice(0, 80))} maxLength={80} className="h-11" placeholder="给作品起个名字" /><FieldCount value={title.length} max={80} /></Field><Field label="创作过程"><select value={visibility} onChange={(event) => setVisibility(event.target.value as PublishWorkRequest["processVisibility"])} className={`${formControl} h-11`}><option value="private" className="bg-[#1a1a1a]">不公开</option><option value="public" className="bg-[#1a1a1a]">公开</option><option value="tips" className="bg-[#1a1a1a]">支持 Tips</option></select></Field><Field label="描述"><textarea value={description} onChange={(event) => setDescription(event.target.value.slice(0, 500))} maxLength={500} rows={4} className={`${formControl} min-h-28 resize-y py-3`} placeholder="补充作品背景或创作说明" /><FieldCount value={description.length} max={500} /></Field><div className="space-y-3"><Field label="视频资产 ID" required><Input value={videoAssetId} onChange={(event) => setVideoAssetId(event.target.value)} className="h-11" placeholder="由资产接口返回" /></Field><Field label="封面资产 ID" required><Input value={coverAssetId} onChange={(event) => setCoverAssetId(event.target.value)} className="h-11" placeholder="由资产接口返回" /></Field></div><p className="sm:col-span-2 rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-3 py-3 text-xs leading-5 text-white/40">首页只提交已归属当前项目的 `assetId`。当前未实现文件上传和资产选择，不会把本地文件名伪装成可发布媒体。</p>{formError || error ? <p className="sm:col-span-2 rounded-lg border border-red-300/20 bg-red-300/[0.06] px-3 py-3 text-sm text-red-100" role="alert">{formError || error}</p> : null}{result ? <p className="sm:col-span-2 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-3 text-sm text-white/80" role="status">{publishStatusLabel(result.status)}{result.error ? `：${result.error.message}` : "。作品流会在服务端状态更新后刷新。"}</p> : null}</div>
          <div className="flex flex-col-reverse gap-2 border-t border-white/[0.08] px-5 py-4 sm:flex-row sm:justify-end sm:px-7"><button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/65 transition-[background-color,color,transform] duration-150 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]">取消</button><button type="submit" disabled={submitting} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-[#141414] transition-[background-color,opacity,transform] duration-150 hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96] disabled:cursor-wait disabled:opacity-55">{submitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}{authenticated ? "发布并投稿" : "登录后发布"}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label className="relative block text-sm font-semibold text-white/75">{label}{required ? <span className="ml-1 text-white/70" aria-hidden="true">*</span> : null}{children}</label>;
}

function FieldCount({ value, max }: { value: number; max: number }) {
  return <span className="absolute bottom-2 right-2 text-[10px] font-normal tabular-nums text-white/35">{value}/{max}</span>;
}

function publishStatusLabel(status: PublishWorkResponse["status"]) {
  return ({ queued: "已进入发布队列", reviewing: "正在审核", published: "已发布", rejected: "发布被拒绝" })[status];
}
