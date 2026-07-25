import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";

export function LegalDoc({ title, updatedAt, children }: { title: string; updatedAt: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f3f0eb] text-[#202328]">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2 text-xl font-black tracking-[-0.08em]">
            <span className="grid size-9 place-items-center rounded-[12px] bg-[#202328] text-white"><Sparkles className="size-4" /></span>
            知影
          </Link>
          <Link href="/register" className="inline-flex items-center gap-1 text-sm font-bold text-[#555a60] hover:text-[#0e8186]">
            <ArrowLeft className="size-4" />
            返回注册
          </Link>
        </div>
        <article className="rounded-[18px] border border-[#e4dfd7] bg-[#fbfaf8] p-6 shadow-[0_18px_50px_rgba(32,35,40,0.06)] sm:p-8">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0e8186]">Legal</p>
          <h1 className="mt-3 text-3xl font-black tracking-[-0.06em]">{title}</h1>
          <p className="mt-2 text-xs text-[#8f9498]">更新日期：{updatedAt}</p>
          <div className="mt-8 space-y-5 text-sm leading-7 text-[#555a60]">{children}</div>
        </article>
      </div>
    </main>
  );
}
