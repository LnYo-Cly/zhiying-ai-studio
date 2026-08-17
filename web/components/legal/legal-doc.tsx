import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";

/** 公开法务页：默认浅色（与注册/登录同系）；系统深色偏好时切深色底。 */
export function LegalDoc({ title, updatedAt, children }: { title: string; updatedAt: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f3f0eb] text-[#202328] [@media(prefers-color-scheme:dark)]:bg-surface-deep [@media(prefers-color-scheme:dark)]:text-[#f4f4f5]">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2 text-xl font-black tracking-[-0.08em]">
            <span className="grid size-9 place-items-center rounded-[12px] bg-[#202328] text-white [@media(prefers-color-scheme:dark)]:bg-[#f2f2f3] [@media(prefers-color-scheme:dark)]:text-[#17181a]"><Sparkles className="size-4" /></span>
            知影
          </Link>
          <Link href="/register" className="inline-flex items-center gap-1 text-sm font-bold text-[#555a60] hover:text-[#0e8186] [@media(prefers-color-scheme:dark)]:text-ink-muted [@media(prefers-color-scheme:dark)]:hover:text-ink-bright">
            <ArrowLeft className="size-4" />
            返回注册
          </Link>
        </div>
        <article className="rounded-[18px] border border-[#e4dfd7] bg-[#fbfaf8] p-6 shadow-[0_18px_50px_rgba(32,35,40,0.06)] sm:p-8 [@media(prefers-color-scheme:dark)]:border-line-soft [@media(prefers-color-scheme:dark)]:bg-surface-panel [@media(prefers-color-scheme:dark)]:shadow-[0_18px_50px_rgba(0,0,0,0.35)]">
          <h1 className="text-3xl font-black tracking-[-0.06em]">{title}</h1>
          <p className="mt-2 text-xs text-[#8f9498]">更新日期：{updatedAt}</p>
          <div className="mt-8 space-y-5 text-sm leading-7 text-[#555a60] [@media(prefers-color-scheme:dark)]:text-[#c4c7cc]">{children}</div>
        </article>
      </div>
    </main>
  );
}
