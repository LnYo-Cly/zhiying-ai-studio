"use client";

import Link from "next/link";
import { ArrowLeft, Check, Eye, EyeOff, LoaderCircle, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";

export type AuthMode = "login" | "register" | "forgot";

type AuthPageProps = {
  mode: AuthMode;
  returnTo?: string;
};

type FormState = "idle" | "loading" | "error" | "success";
type LoginMethod = "code" | "password";

const DEFAULT_RETURN_TO = "/create";

const modeCopy: Record<AuthMode, { eyebrow: string; title: string; description: string; action: string }> = {
  login: {
    eyebrow: "欢迎回来",
    title: "登录知影",
    description: "进入你的创作空间，继续整理资产和分镜。",
    action: "登录",
  },
  register: {
    eyebrow: "从一个故事开始",
    title: "创建知影账号",
    description: "先从游客画布开始，登录后再保存你的创作。",
    action: "创建账号",
  },
  forgot: {
    eyebrow: "找回访问权限",
    title: "重置密码",
    description: "验证手机号后，我们会为你准备下一步操作。",
    action: "提交验证",
  },
};

export function AuthPage({ mode, returnTo }: AuthPageProps) {
  const safeReturnTo = sanitizeReturnTo(returnTo);
  const copy = modeCopy[mode];
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("code");
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [formState, setFormState] = useState<FormState>("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (formState !== "loading") {
      return;
    }

    const timer = window.setTimeout(() => {
      setFormState("success");
      setMessage(mode === "forgot" ? "验证流程已完成。" : "表单校验已完成，可以继续体验。");
    }, 650);

    return () => window.clearTimeout(timer);
  }, [formState, mode]);

  const authLinks = useMemo(
    () => ({
      login: buildAuthHref("/login", safeReturnTo),
      register: buildAuthHref("/register", safeReturnTo),
      forgot: buildAuthHref("/forgot-password", safeReturnTo),
    }),
    [safeReturnTo]
  );
  const headerPrompt = mode === "register" ? "已有账号？" : mode === "forgot" ? "想起密码了？" : "还没有账号？";
  const headerLink = mode === "register" || mode === "forgot" ? authLinks.login : authLinks.register;
  const headerLabel = mode === "register" || mode === "forgot" ? "登录" : "注册";

  function sendCode() {
    const phoneError = validatePhone(phone);
    if (phoneError) {
      setFormState("error");
      setMessage(phoneError);
      return;
    }

    setCountdown(60);
    setFormState("idle");
    setMessage("演示验证码请求已记录，接入短信服务后会发送到该手机号。");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = validateForm({ mode, phone, code, password, confirmPassword, loginMethod, agree });

    if (error) {
      setFormState("error");
      setMessage(error);
      return;
    }

    setFormState("loading");
    setMessage("");
  }

  function resetForm() {
    setFormState("idle");
    setMessage("");
  }

  return (
    <main className="min-h-screen bg-[#f3f0eb] text-[#202328]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(360px,0.92fr)_minmax(520px,1.08fr)]">
        <aside className="relative hidden overflow-hidden bg-[#202328] text-white lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(40,46,52,0.98),rgba(18,20,23,0.98))]" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(180deg,transparent,rgba(42,213,216,0.10))]" />
          <div className="relative z-10">
            <Link href="/" className="inline-flex items-center gap-3 text-white" aria-label="返回知影首页">
              <span className="grid size-10 place-items-center rounded-[13px] bg-white text-[#202328]"><Sparkles className="size-5" /></span>
              <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
            </Link>
            <div className="mt-24 max-w-[420px]">
              <p className="text-xs font-black uppercase tracking-[0.24em] text-[#7de4e6]">Creative Workbench</p>
              <h1 className="mt-5 text-4xl font-black leading-[1.08] tracking-[-0.07em] xl:text-5xl">
                把故事留在<br />一条可控的创作线上
              </h1>
              <p className="mt-6 max-w-[340px] text-sm leading-7 text-white/58">
                角色、场景、分镜和参考帧，都从你的创作空间开始保持一致。
              </p>
            </div>
          </div>

          <div className="relative z-10 max-w-[440px]">
            <div className="grid grid-cols-[1.1fr_0.9fr] gap-2.5">
              <StoryFrame label="角色卡" tone="bg-[linear-gradient(145deg,#163740,#2b8c92_50%,#e4c67d)]" />
              <StoryFrame label="场景卡" tone="bg-[linear-gradient(145deg,#17242e,#3d6170_54%,#e7dfcc)]" />
              <StoryFrame label="首尾帧" tone="bg-[linear-gradient(145deg,#34252b,#a05e61_52%,#f1c78b)]" wide />
            </div>
            <div className="mt-5 flex items-center gap-2 text-xs font-medium text-white/42">
              <ShieldCheck className="size-4 text-[#7de4e6]" />
              你的资产属于你的创作空间
            </div>
          </div>
        </aside>

        <section className="flex min-h-screen flex-col bg-[#fbfaf8] px-5 py-5 sm:px-8 lg:px-14 lg:py-8 xl:px-24">
          <header className="flex items-center justify-between gap-4">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[#555a60] transition hover:text-[#202328] lg:hidden">
              <ArrowLeft className="size-4" />
              返回首页
            </Link>
            <div className="ml-auto flex items-center gap-2 text-sm text-[#73777c]">
              <span className="hidden sm:inline">{headerPrompt}</span>
              <Link href={headerLink} className="font-black text-[#202328] underline decoration-[#a6dfe0] decoration-2 underline-offset-4 transition hover:text-[#0e8186]">
                {headerLabel}
              </Link>
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center py-10">
            <div className="mb-8 lg:hidden">
              <Link href="/" className="inline-flex items-center gap-2 text-2xl font-black tracking-[-0.08em] text-[#202328]">
                <span className="grid size-9 place-items-center rounded-[12px] bg-[#202328] text-white"><Sparkles className="size-4" /></span>
                知影
              </Link>
            </div>

            <div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-[#0e8186]">{copy.eyebrow}</p>
              <h2 className="mt-3 text-3xl font-black tracking-[-0.07em] text-[#202328] sm:text-[38px]">{copy.title}</h2>
              <p className="mt-3 max-w-[380px] text-sm leading-6 text-[#73777c]">{copy.description}</p>
            </div>

            {formState === "success" ? (
              <SuccessState mode={mode} message={message} successHref={mode === "forgot" ? authLinks.login : safeReturnTo} onReset={resetForm} />
            ) : (
              <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
                {mode === "login" ? (
                  <div className="flex border-b border-[#e2dfda]" role="tablist" aria-label="登录方式">
                    <button type="button" role="tab" aria-selected={loginMethod === "code"} onClick={() => { setLoginMethod("code"); resetForm(); }} className={`relative px-1 pb-3 pr-5 text-sm font-black transition ${loginMethod === "code" ? "text-[#202328]" : "text-[#9a9da1]"}`}>
                      验证码登录
                      {loginMethod === "code" ? <span className="absolute inset-x-0 bottom-[-1px] h-0.5 bg-[#1f9ca0]" /> : null}
                    </button>
                    <button type="button" role="tab" aria-selected={loginMethod === "password"} onClick={() => { setLoginMethod("password"); resetForm(); }} className={`relative px-1 pb-3 text-sm font-black transition ${loginMethod === "password" ? "text-[#202328]" : "text-[#9a9da1]"}`}>
                      密码登录
                      {loginMethod === "password" ? <span className="absolute inset-x-0 bottom-[-1px] h-0.5 bg-[#1f9ca0]" /> : null}
                    </button>
                  </div>
                ) : null}

                <Field label="手机号" htmlFor="phone" hint="仅用于登录和找回账号">
                  <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={11} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))} placeholder="请输入手机号" aria-invalid={formState === "error" && !validatePhone(phone)} className="auth-input" />
                </Field>

                {mode !== "login" || loginMethod === "code" ? (
                  <Field label="验证码" htmlFor="code" hint={countdown > 0 ? `${countdown}s 后可重新发送` : "验证码为 6 位数字"}>
                    <div className="relative">
                      <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="请输入验证码" className="auth-input pr-28" />
                      <button type="button" onClick={sendCode} disabled={countdown > 0} className="absolute right-1.5 top-1.5 h-10 min-w-[106px] rounded-[9px] px-3 text-xs font-black text-[#0e8186] transition hover:bg-[#e8f7f7] disabled:cursor-not-allowed disabled:text-[#a7abad]">
                        {countdown > 0 ? `${countdown}s 后重发` : "获取验证码"}
                      </button>
                    </div>
                  </Field>
                ) : (
                  <Field label="密码" htmlFor="password">
                    <PasswordInput id="password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="current-password" />
                  </Field>
                )}

                {mode === "register" ? (
                  <>
                    <Field label="设置密码" htmlFor="password" hint="至少 8 位，建议包含数字和字母">
                      <PasswordInput id="password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="new-password" />
                    </Field>
                    <Field label="确认密码" htmlFor="confirm-password">
                      <PasswordInput id="confirm-password" value={confirmPassword} onChange={setConfirmPassword} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="new-password" />
                    </Field>
                    <label className="flex items-start gap-2.5 text-xs leading-5 text-[#73777c]">
                      <input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} className="mt-0.5 size-4 accent-[#1f9ca0]" />
                      <span>我已阅读并同意 <span className="font-bold text-[#202328] underline underline-offset-2">用户协议</span> 和 <span className="font-bold text-[#202328] underline underline-offset-2">隐私政策</span></span>
                    </label>
                  </>
                ) : null}

                {mode === "login" ? <div className="flex justify-end"><Link href={authLinks.forgot} className="text-xs font-bold text-[#73777c] underline underline-offset-2 transition hover:text-[#0e8186]">忘记密码？</Link></div> : null}

                {formState === "error" ? <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-[#fff0ed] px-3.5 py-3 text-xs leading-5 text-[#b4493f]"><MessageCircle className="mt-0.5 size-4 shrink-0" />{message}</div> : null}
                {formState === "idle" && message ? <div role="status" className="flex items-start gap-2 rounded-[10px] bg-[#eaf8f7] px-3.5 py-3 text-xs leading-5 text-[#277579]"><MessageCircle className="mt-0.5 size-4 shrink-0" />{message}</div> : null}

                <button type="submit" disabled={formState === "loading"} aria-busy={formState === "loading"} className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#202328] text-sm font-black text-white shadow-[0_12px_24px_rgba(32,35,40,0.16)] transition hover:bg-[#101216] disabled:cursor-wait disabled:opacity-70">
                  {formState === "loading" ? <LoaderCircle className="size-4 animate-spin" /> : null}
                  {formState === "loading" ? "处理中..." : copy.action}
                </button>
              </form>
            )}

            <div className="mt-8 flex items-center gap-3 text-xs text-[#a0a3a7] before:h-px before:flex-1 before:bg-[#e6e2dc] after:h-px after:flex-1 after:bg-[#e6e2dc]">或者</div>
            <Link href="/create" className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-[10px] border border-[#ddd9d2] bg-white text-sm font-bold text-[#555a60] transition hover:border-[#b7dfe0] hover:bg-[#f7fcfc] hover:text-[#0e8186]">先以游客身份进入画布</Link>
            <p className="mt-5 text-center text-[11px] leading-5 text-[#a0a3a7]">当前为本地界面演示，短信、账号和云端保存将在后端接入后启用。</p>
          </div>
        </section>
      </div>
    </main>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="block"><span className="mb-2 flex items-center justify-between gap-3 text-xs font-black text-[#555a60]"><span>{label}</span>{hint ? <span className="font-medium text-[#a0a3a7]">{hint}</span> : null}</span>{children}</label>;
}

function PasswordInput({ id, value, onChange, visible, onToggle, autoComplete }: { id: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void; autoComplete: string }) {
  return <div className="relative"><input id={id} name={id} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} placeholder="请输入密码" className="auth-input pr-12" /><button type="button" onClick={onToggle} aria-label={visible ? "隐藏密码" : "显示密码"} className="absolute right-1 top-1 grid size-11 place-items-center rounded-[9px] text-[#8f9498] transition hover:bg-[#f0f4f4] hover:text-[#0e8186]">{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>;
}

function StoryFrame({ label, tone, wide = false }: { label: string; tone: string; wide?: boolean }) {
  return <div className={`${wide ? "col-span-2" : ""} relative h-24 overflow-hidden rounded-[12px] border border-white/10 ${tone}`}><div className="absolute inset-0 bg-[linear-gradient(transparent_49%,rgba(255,255,255,0.16)_50%,transparent_51%),linear-gradient(90deg,transparent_49%,rgba(255,255,255,0.16)_50%,transparent_51%)] bg-[size:100%_22px,22px_100%] opacity-40" /><div className="absolute inset-x-3 bottom-3 flex items-center justify-between text-[10px] font-black uppercase tracking-[0.16em] text-white/80"><span>{label}</span><span>01</span></div></div>;
}

function SuccessState({ mode, message, successHref, onReset }: { mode: AuthMode; message: string; successHref: string; onReset: () => void }) {
  const actionLabel = mode === "forgot" ? "返回登录" : "继续进入画布";
  return <div className="mt-8 rounded-[12px] border border-[#c6e8e6] bg-[#effafa] p-5"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-[#d5f1ef] text-[#0e8186]"><Check className="size-5" /></span><div><h3 className="text-sm font-black text-[#202328]">{mode === "forgot" ? "验证流程已完成" : "表单校验已完成"}</h3><p className="mt-1 text-xs text-[#5d7779]">{message}</p></div></div><div className="mt-5 flex flex-col gap-2 sm:flex-row"><Link href={successHref} className="inline-flex h-10 flex-1 items-center justify-center rounded-[9px] bg-[#202328] px-4 text-sm font-black text-white transition hover:bg-[#101216]">{actionLabel}</Link><button type="button" onClick={onReset} className="h-10 rounded-[9px] border border-[#c6e8e6] px-4 text-sm font-bold text-[#277579] transition hover:bg-white">返回修改</button></div></div>;
}

function sanitizeReturnTo(value?: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return DEFAULT_RETURN_TO;
  }

  return value;
}

function buildAuthHref(path: string, returnTo: string) {
  return returnTo === DEFAULT_RETURN_TO ? path : `${path}?returnTo=${encodeURIComponent(returnTo)}`;
}

function validatePhone(phone: string) {
  return /^1\d{10}$/.test(phone) ? "" : "请输入正确的 11 位手机号。";
}

function validateForm({ mode, phone, code, password, confirmPassword, loginMethod, agree }: { mode: AuthMode; phone: string; code: string; password: string; confirmPassword: string; loginMethod: LoginMethod; agree: boolean }) {
  const phoneError = validatePhone(phone);
  if (phoneError) return phoneError;
  if (mode !== "login" || loginMethod === "code") {
    if (!/^\d{6}$/.test(code)) return "请输入 6 位数字验证码。";
  }
  if (mode === "login" && loginMethod === "password" && password.length < 8) return "密码至少需要 8 位。";
  if (mode === "register") {
    if (password.length < 8) return "密码至少需要 8 位。";
    if (password !== confirmPassword) return "两次输入的密码不一致。";
    if (!agree) return "请先同意用户协议和隐私政策。";
  }
  return "";
}
