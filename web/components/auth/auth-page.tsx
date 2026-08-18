"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, Eye, EyeOff, LoaderCircle, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";

import { fetchCurrentUser, forgotPassword, getStoredUser, loginWithEmail, logout, registerWithEmail, resetPassword, type AuthError, type AuthUser } from "@/lib/auth/auth-client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { validateAuthForm } from "@/lib/auth/auth-form-validation";
import { LEGAL_DOCS, type LegalDocKey } from "@/lib/zhiying/legal-content";
import { AlreadySignedInPanel } from "./already-signed-in-panel";

export type AuthMode = "login" | "register" | "forgot" | "reset";

type AuthPageProps = {
  mode: AuthMode;
  returnTo?: string;
  /** reset 模式：邮件链接里的重置 token。 */
  resetToken?: string;
};

type FormState = "idle" | "loading" | "error" | "success";

const DEFAULT_RETURN_TO = "/";

const modeCopy: Record<AuthMode, { eyebrow: string; title: string; description: string; action: string }> = {
  login: {
    eyebrow: "欢迎回来",
    title: "登录知影",
    description: "使用邮箱和密码进入你的创作空间。",
    action: "登录",
  },
  register: {
    eyebrow: "从一个故事开始",
    title: "创建知影账号",
    description: "注册后请打开验证邮件，验证完成会自动建立登录态。",
    action: "创建账号",
  },
  forgot: {
    eyebrow: "找回访问权限",
    title: "重置密码",
    description: "输入注册邮箱，我们会发送重置链接（30 分钟内有效）。",
    action: "发送重置邮件",
  },
  reset: {
    eyebrow: "设置新密码",
    title: "重置密码",
    description: "为新密码至少设置 10 位，完成后返回登录。",
    action: "重置密码",
  },
};

export function AuthPage({ mode, returnTo, resetToken }: AuthPageProps) {
  const safeReturnTo = sanitizeReturnTo(returnTo);
  const router = useRouter();
  const copy = modeCopy[mode];
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formState, setFormState] = useState<FormState>("idle");
  const [message, setMessage] = useState("");
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  useEffect(() => {
    setCurrentUser(getStoredUser());
    fetchCurrentUser().then(setCurrentUser).catch(() => undefined);
  }, []);

  // Redirect after login success
  useEffect(() => {
    if (mode === "login" && formState === "success") {
      const timer = window.setTimeout(() => router.replace(safeReturnTo), 350);
      return () => window.clearTimeout(timer);
    }
  }, [formState, mode, router, safeReturnTo]);

  const authLinks = useMemo(
    () => ({
      login: buildAuthHref("/login", safeReturnTo),
      register: buildAuthHref("/register", safeReturnTo),
      forgot: buildAuthHref("/forgot-password", safeReturnTo),
    }),
    [safeReturnTo]
  );
  const headerPrompt = mode === "register" ? "已有账号？" : mode === "forgot" || mode === "reset" ? "想起密码了？" : "还没有账号？";
  const [headerLink, headerLabel] = mode !== "login" ? [authLinks.login, "登录"] : [authLinks.register, "注册"];

  async function handleLogout() {
    await logout();
    setCurrentUser(null);
    setFormState("idle");
    setMessage("已退出当前登录态。");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = validateAuthForm({ mode, email, password, confirmPassword, agree });
    if (error) {
      setFormState("error");
      setMessage(error);
      return;
    }

    setFormState("loading");
    setMessage("");
    try {
      if (mode === "login") {
        const session = await loginWithEmail({ email: email.trim(), password });
        setCurrentUser(session.user);
        setFormState("success");
        toast.add({ title: "登录成功", type: "success", description: `欢迎回来，${session.user.displayName || session.user.email}` });
        setMessage("登录成功，正在进入工作台…");
      } else if (mode === "register") {
        const result = await registerWithEmail({ email: email.trim(), password, displayName: displayName.trim() || undefined });
        setFormState("success");
        setMessage(`验证邮件已发送到 ${result.email}，请在 ${Math.ceil(result.expiresInSeconds / 60)} 分钟内完成验证。`);
      } else if (mode === "forgot") {
        const result = await forgotPassword({ email: email.trim() });
        setFormState("success");
        setMessage(`如果该邮箱已注册，重置邮件已发送到 ${result.email}，${Math.ceil(result.expiresInSeconds / 60)} 分钟内有效。请查收（含垃圾邮件箱）。`);
      } else {
        // reset：token 来自邮件链接，新密码校验已由 validateAuthForm 完成
        if (!resetToken) {
          setFormState("error");
          setMessage("重置链接无效，请重新获取邮件。");
          return;
        }
        const result = await resetPassword({ token: resetToken, newPassword: password });
        setFormState("success");
        setMessage(result.ok ? "密码已重置，请使用新密码登录。" : "重置失败，请重新获取邮件链接。");
      }
    } catch (error) {
      setFormState("error");
      setMessage(formatError(error as AuthError));
    }
  }

  function resetForm() {
    setFormState("idle");
    setMessage("");
  }

  return (
    <main className="min-h-screen bg-[#f3f0eb] text-[#202328]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(320px,0.88fr)_minmax(480px,1.12fr)]">
        <aside className="relative hidden overflow-hidden bg-[#202328] text-white lg:flex lg:flex-col lg:justify-between lg:p-8 xl:p-10">
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(40,46,52,0.98),rgba(18,20,23,0.98))]" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(180deg,transparent,rgba(255,255,255,0.04))]" />
          <div className="relative z-10">
            <Link href="/" className="inline-flex items-center gap-3 text-white" aria-label="返回知影首页">
              <span className="grid size-10 place-items-center rounded-[13px] bg-white text-[#202328]"><Sparkles className="size-5" /></span>
              <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
            </Link>
            <div className="mt-16 max-w-[420px] pb-2">
              <p className="text-xs font-black uppercase tracking-[0.24em] text-white/45">Creative Workbench</p>
              <h1 className="mt-4 text-3xl font-black leading-[1.08] tracking-[-0.07em] xl:text-4xl">
                把故事留在<br />一条可控的创作线上
              </h1>
            </div>
          </div>

          <div className="relative z-10 max-w-[460px]">
            <div className="rounded-[18px] border border-white/10 bg-white/[0.04] p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] backdrop-blur-[2px]">
              <div className="mb-3 flex items-center justify-between px-1">
                <span className="text-[11px] font-black uppercase tracking-[0.18em] text-white/55">Asset Continuity</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/70">v1</span>
              </div>
              <div className="grid grid-cols-[1.12fr_0.88fr] gap-2.5">
                <StoryFrame label="角色卡" tone="bg-[linear-gradient(145deg,#1f2429,#3a4248_50%,#6b7280)]" />
                <StoryFrame label="场景卡" tone="bg-[linear-gradient(145deg,#1f2429,#3a4248_54%,#9ca3af)]" />
                <StoryFrame label="首尾帧" tone="bg-[linear-gradient(145deg,#2a2a2a,#4b4b4b_52%,#9ca3af)]" wide />
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-[12px] bg-black/20 px-3 py-2 text-xs font-medium text-white/55">
                <ShieldCheck className="size-4 shrink-0 text-white/55" />
                你的资产属于你的创作空间
              </div>
            </div>
          </div>
        </aside>

        <section className="flex min-h-screen flex-col bg-[#fbfaf8] px-5 py-4 sm:px-8 lg:px-12 lg:py-5 xl:px-20">
          <header className="flex items-center justify-between gap-4">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[#555a60] transition hover:text-[#202328] lg:hidden">
              <ArrowLeft className="size-4" />
              返回首页
            </Link>
            <div className="ml-auto flex items-center gap-2 text-sm text-[#62666c]">
              <span className="hidden sm:inline">{headerPrompt}</span>
              <Link href={headerLink} className="font-black text-[#202328] underline decoration-[#c9c6c0] decoration-2 underline-offset-4 transition hover:text-[#202328]">{headerLabel}</Link>
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center py-4 sm:py-6">
            <div className="mb-8 lg:hidden">
              <Link href="/" className="inline-flex items-center gap-2 text-2xl font-black tracking-[-0.08em] text-[#202328]">
                <span className="grid size-9 place-items-center rounded-[12px] bg-[#202328] text-white"><Sparkles className="size-4" /></span>
                知影
              </Link>
            </div>

            <div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-[#555a60]">{copy.eyebrow}</p>
              <h2 className="mt-2 text-[28px] font-black tracking-[-0.07em] text-[#202328] sm:text-[32px]">{copy.title}</h2>
              <p className="mt-2 max-w-[380px] text-sm leading-6 text-[#62666c]">{copy.description}</p>
            </div>

            {currentUser && mode === "login" && formState !== "success" ? (
              <AlreadySignedInPanel email={currentUser.email} onContinue={() => router.replace(safeReturnTo)} onSwitch={handleLogout} />
            ) : null}

            {formState === "success" ? (
              <SuccessState mode={mode} message={message} successHref={mode === "register" || mode === "forgot" || mode === "reset" ? authLinks.login : safeReturnTo} onReset={resetForm} />
            ) : currentUser && mode === "login" ? null : (
              <form method="post" className="mt-5 space-y-3.5" onSubmit={handleSubmit} noValidate>
                {mode !== "reset" ? (
                  <Field label="邮箱" htmlFor="email" hint="用于登录和接收验证邮件">
                    <Input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="h-11 rounded-[10px]" />
                  </Field>
                ) : null}

                {mode === "register" ? (
                  <Field label="显示名" htmlFor="display-name" hint="可选">
                    <Input id="display-name" name="displayName" type="text" autoComplete="name" maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="创作者名称" className="h-11 rounded-[10px]" />
                  </Field>
                ) : null}

                {mode !== "forgot" ? (
                  <Field label="密码" htmlFor="password" hint={mode === "register" || mode === "reset" ? "至少 10 位" : undefined}>
                    <PasswordInput id="password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
                  </Field>
                ) : null}

                {mode === "register" || mode === "reset" ? (
                  <Field label="确认密码" htmlFor="confirm-password">
                    <PasswordInput id="confirm-password" value={confirmPassword} onChange={setConfirmPassword} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="new-password" />
                  </Field>
                ) : null}

                {mode === "register" ? (
                  <label className="flex items-start gap-2.5 text-xs leading-5 text-[#62666c]">
                    <input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} className="mt-0.5 size-4 accent-[#202328]" />
                    <span>
                      我已阅读并同意{" "}
                      <button type="button" onClick={() => setLegalDoc("terms")} className="font-bold text-[#202328] underline underline-offset-2 hover:text-[#202328]">用户协议</button>
                      {" "}和{" "}
                      <button type="button" onClick={() => setLegalDoc("privacy")} className="font-bold text-[#202328] underline underline-offset-2 hover:text-[#202328]">隐私政策</button>
                    </span>
                  </label>
                ) : null}

                {mode === "login" ? <div className="flex justify-end"><Link href={authLinks.forgot} className="text-xs font-bold text-[#62666c] underline underline-offset-2 transition hover:text-[#202328]">忘记密码？</Link></div> : null}

                {formState === "error" ? <Notice tone="error">{message}</Notice> : null}
                {formState === "idle" && message ? <Notice tone="info">{message}</Notice> : null}

                <button type="submit" disabled={formState === "loading"} aria-busy={formState === "loading"} className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--brand)] text-sm font-black text-[var(--brand-foreground)] shadow-[0_12px_24px_rgba(32,35,40,0.16)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-70">
                  {formState === "loading" ? <LoaderCircle className="size-4 animate-spin" /> : null}
                  {formState === "loading" ? "处理中..." : copy.action}
                </button>
              </form>
            )}

            {!(currentUser && mode === "login" && formState !== "success") ? (
              <>
                <div className="mt-5 flex items-center gap-3 text-xs text-[#62666c] before:h-px before:flex-1 before:bg-[#e6e2dc] after:h-px after:flex-1 after:bg-[#e6e2dc]">或者</div>
                <Link href="/" className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-[10px] border border-[#ddd9d2] bg-white text-sm font-bold text-[#555a60] transition hover:border-[#c9c6c0] hover:bg-[#f5f3ef] hover:text-[#202328]">返回首页</Link>
              </>
            ) : <Link href="/" className="mt-4 inline-flex h-10 w-full items-center justify-center text-sm font-bold text-[#62666c] underline-offset-2 hover:text-[#202328] hover:underline">返回首页</Link>}
          </div>
        </section>
      </div>
      <Dialog open={legalDoc !== null} onOpenChange={(open) => { if (!open) setLegalDoc(null); }}>
        <DialogContent className="max-h-[80vh] w-[min(92vw,640px)] overflow-hidden rounded-[18px] bg-[#fbfaf8] p-0 text-[#202328] sm:max-w-[640px]">
          {legalDoc ? (
            <>
              <DialogHeader className="border-b border-[#ece7df] px-5 py-4">
                <DialogTitle className="text-lg font-black tracking-[-0.04em] text-[#202328]">{LEGAL_DOCS[legalDoc].title}</DialogTitle>
                <DialogDescription className="text-xs text-[#62666c]">更新日期：{LEGAL_DOCS[legalDoc].updatedAt}</DialogDescription>
              </DialogHeader>
              <div className="max-h-[min(60vh,520px)] space-y-4 overflow-y-auto px-5 py-4 text-sm leading-7 text-[#555a60]">
                {LEGAL_DOCS[legalDoc].body}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="block"><span className="mb-1.5 flex items-center justify-between gap-3 text-xs font-black text-[#555a60]"><span>{label}</span>{hint ? <span className="font-medium text-[#62666c]">{hint}</span> : null}</span>{children}</label>;
}

function PasswordInput({ id, value, onChange, visible, onToggle, autoComplete }: { id: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void; autoComplete: string }) {
  return <div className="relative"><Input id={id} name={id} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} placeholder="请输入密码" className="h-11 rounded-[10px] pr-12" /><button type="button" onClick={onToggle} aria-label={visible ? "隐藏密码" : "显示密码"} className="absolute right-1 top-1 grid size-11 place-items-center rounded-[9px] text-[#62666c] transition hover:bg-[#f0f0ef] hover:text-[#202328]">{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>;
}

function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  const cls = tone === "error" ? "bg-[#fff0ed] text-[#b4493f]" : "bg-[#f3f1ec] text-[#555a60]";
  return <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-[10px] px-3.5 py-3 text-xs leading-5 ${cls}`}>{tone === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0" /> : <MessageCircle className="mt-0.5 size-4 shrink-0" />}{children}</div>;
}

function StoryFrame({ label, tone, wide = false }: { label: string; tone: string; wide?: boolean }) {
  return <div className={`${wide ? "col-span-2" : ""} relative h-20 overflow-hidden rounded-[12px] border border-white/10 ${tone}`}><div className="absolute inset-0 bg-[linear-gradient(transparent_49%,rgba(255,255,255,0.16)_50%,transparent_51%),linear-gradient(90deg,transparent_49%,rgba(255,255,255,0.16)_50%,transparent_51%)] bg-[size:100%_22px,22px_100%] opacity-40" /><div className="absolute inset-x-3 bottom-3 flex items-center justify-between text-[11px] font-black uppercase tracking-[0.16em] text-white/80"><span>{label}</span><span>01</span></div></div>;
}

function SuccessState({ mode, message, successHref, onReset }: { mode: AuthMode; message: string; successHref: string; onReset: () => void }) {
  const title = mode === "register" ? "请查收验证邮件" : mode === "forgot" ? "请查收重置邮件" : mode === "reset" ? "密码已重置" : "登录成功";
  return <div className="mt-8 rounded-[12px] border border-[#dcd9d3] bg-[#f3f1ec] p-5"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-[#e9e6e0] text-[#555a60]"><Check className="size-5" /></span><div><h3 className="text-sm font-black text-[#202328]">{title}</h3><p className="mt-1 text-xs text-[#555a60]">{message}</p></div></div><div className="mt-5 flex flex-col gap-2 sm:flex-row"><Link href={successHref} className="inline-flex h-10 flex-1 items-center justify-center rounded-[9px] bg-[var(--brand)] px-4 text-sm font-black text-[var(--brand-foreground)] transition hover:opacity-90">{mode === "login" ? "进入首页" : "去登录"}</Link><button type="button" onClick={onReset} className="h-10 rounded-[9px] border border-[#dcd9d3] px-4 text-sm font-bold text-[#555a60] transition hover:bg-white">返回修改</button></div></div>;
}

function sanitizeReturnTo(value?: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || hasControlChar(value)) return DEFAULT_RETURN_TO;
  return value;
}

// 拒绝 returnTo 中的控制字符，防止开放重定向利用不可见字符隐藏目标。
function hasControlChar(value: string) {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) < 32) return true;
  }
  return false;
}

function buildAuthHref(path: string, returnTo: string) {
  return returnTo === DEFAULT_RETURN_TO ? path : `${path}?returnTo=${encodeURIComponent(returnTo)}`;
}

function formatError(error: AuthError) {
  const suffix = error.requestId ? `（requestId: ${error.requestId}）` : "";
  return `${error.message || "请求失败，请稍后重试。"}${suffix}`;
}
