"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, LoaderCircle, MessageCircle, Sparkles } from "lucide-react";

import { verifyEmailToken, type AuthError, type AuthUser } from "@/lib/auth/auth-client";

export function VerifyEmailPage({ token, returnTo }: { token?: string; returnTo: string }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "success" | "error">(token ? "loading" : "error");
  const [message, setMessage] = useState(token ? "正在验证邮箱..." : "验证链接缺少 token。请重新打开邮件里的完整链接。");
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    verifyEmailToken(token)
      .then((session) => {
        if (cancelled) return;
        setUser(session.user);
        setState("success");
        setMessage("邮箱已验证，登录态已建立。");
        window.setTimeout(() => router.replace(returnTo), 500);
      })
      .catch((error: AuthError) => {
        if (cancelled) return;
        setState("error");
        setMessage(formatError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <main className="grid min-h-screen place-items-center bg-auth-paper px-5 text-auth-ink">
      <section className="w-full max-w-[460px] rounded-[16px] border border-auth-line-soft bg-auth-card p-6 shadow-[0_24px_70px_rgba(32,35,40,0.10)]">
        <Link href="/" className="inline-flex items-center gap-2 text-2xl font-black tracking-[-0.08em]">
          <span className="grid size-9 place-items-center rounded-[12px] bg-auth-ink text-ink"><Sparkles className="size-4" /></span>
          知影
        </Link>

        <div className="mt-8 flex items-start gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${state === "success" ? "bg-auth-teal-tint text-auth-teal" : state === "error" ? "bg-auth-error-tint text-auth-error" : "bg-auth-teal-tint text-auth-ink-floor"}`}>
            {state === "loading" ? <LoaderCircle className="size-5 animate-spin" /> : state === "success" ? <Check className="size-5" /> : <MessageCircle className="size-5" />}
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-[-0.06em]">邮箱验证</h1>
            <p className="mt-2 text-sm leading-6 text-auth-ink-floor">{message}</p>
            {user ? <p className="mt-2 text-xs text-auth-teal">当前账号：{user.email}</p> : null}
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 sm:flex-row">
          <Link href={state === "success" ? returnTo : "/login"} className="inline-flex h-11 flex-1 items-center justify-center rounded-[12px] bg-auth-ink px-4 text-sm font-black text-ink transition hover:bg-auth-ink-strong">
            {state === "success" ? "进入首页" : "返回登录"}
          </Link>
          <Link href="/register" className="inline-flex h-11 items-center justify-center rounded-[12px] border border-auth-line px-4 text-sm font-bold text-auth-ink-muted transition hover:border-auth-teal-soft hover:bg-surface-hover hover:text-auth-teal">
            重新注册
          </Link>
        </div>
      </section>
    </main>
  );
}

function formatError(error: AuthError) {
  const suffix = error.requestId ? `（requestId: ${error.requestId}）` : "";
  return `${error.message}${suffix}`;
}
