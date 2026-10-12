"use client";

// 多选操作栏按钮原语（从 multi-select-layer 拆出：对齐条与主栏共用，同一能力一个实现）。

const toolbarButtonClass = "flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-[13px] text-ink transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]";

export function ToolbarTextButton({ className = "", children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${toolbarButtonClass} ${className}`} {...rest}>{children}</button>;
}

export function ToolbarIconButton({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={`grid size-8 place-items-center ${toolbarButtonClass.replace("text-ink", "text-ink-muted")}`} {...rest}>{children}</button>;
}
