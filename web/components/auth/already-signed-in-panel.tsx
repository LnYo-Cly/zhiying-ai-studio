"use client";

export function AlreadySignedInPanel({ email, onContinue, onSwitch }: { email: string; onContinue: () => void; onSwitch: () => void }) {
  return (
    <div className="mt-6 flex flex-col gap-3.5 rounded-[12px] border border-auth-line bg-auth-card-warm p-5" data-auth-already-signed-in>
      <p className="text-sm text-auth-ink-muted">当前已登录为 <b className="text-auth-ink">{email}</b></p>
      <p className="text-xs leading-5 text-auth-ink-soft">无需再次填写表单。可直接进入工作台，或退出后换账号登录。</p>
      <button type="button" className="flex h-11 w-full items-center justify-center rounded-[12px] bg-[var(--brand)] text-sm font-black text-[var(--brand-foreground)] shadow-[0_12px_24px_rgba(32,35,40,0.16)] transition hover:opacity-90" onClick={onContinue}>进入工作台</button>
      <button type="button" className="flex h-11 w-full items-center justify-center rounded-[12px] border border-auth-line bg-white text-sm font-bold text-auth-ink transition hover:bg-auth-paper-soft" onClick={onSwitch}>退出并切换账号</button>
    </div>
  );
}
