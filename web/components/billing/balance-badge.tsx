import { Gift } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 积分余额徽章 —— 可嵌入导航栏或设置页。
 * 暗色主题紧凑风格，例如 "85 积分 · 标准版"。
 */
export function BalanceBadge({
  balance,
  plan,
  className,
}: {
  balance: number;
  plan?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-muted/60 px-2.5 py-0.5",
        "text-xs font-medium text-foreground/80 ring-1 ring-foreground/10",
        "dark:bg-white/5 dark:text-ink-soft dark:ring-line-strong",
        className,
      )}
      title={`积分余额：${balance}${plan ? ` · ${plan}` : ""}`}
    >
      <Gift aria-hidden="true" className="size-3" />
      <span className="tabular-nums">{balance}</span>
      <span className="text-foreground/50 dark:text-ink-floor">积分</span>
      {plan && (
        <>
          <span className="text-foreground/30 dark:text-ink/20">·</span>
          <span>{plan}</span>
        </>
      )}
    </span>
  );
}
