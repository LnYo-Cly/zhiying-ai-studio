"use client";

export function AlreadySignedInPanel({ email, onContinue, onSwitch }: { email: string; onContinue: () => void; onSwitch: () => void }) {
  return (
    <div className="mt-6 space-y-3.5 rounded-[14px] border border-[#dcd9d3] bg-[#f3f1ec] p-5" data-auth-already-signed-in>
      <p className="text-sm text-[#555a60]">当前已登录为 <b className="text-[#202328]">{email}</b></p>
      <p className="text-xs leading-5 text-[#62666c]">无需再次填写表单。可直接进入工作台，或退出后换账号登录。</p>
      <button type="button" className="flex h-11 w-full items-center justify-center rounded-[10px] bg-[var(--brand)] text-sm font-black text-[var(--brand-foreground)] shadow-[0_12px_24px_rgba(32,35,40,0.16)] transition hover:opacity-90" onClick={onContinue}>进入工作台</button>
      <button type="button" className="flex h-11 w-full items-center justify-center rounded-[10px] border border-[#d0cdc6] bg-white text-sm font-bold text-[#202328] transition hover:bg-[#f7f5f1]" onClick={onSwitch}>退出并切换账号</button>
    </div>
  );
}
