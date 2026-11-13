"use client";

// 上下文用量环 + 点击 Popover（对齐影策截图，诚实口径）。
// 数据源是最近一条 assistant 消息的 tokenInput——「上次请求模型报告的输入 Token」，
// 不是下一次请求预测，也不是计费 Token。无测量值时显「未测量/—」，不补零；
// 切换模型后会话被重置、旧测量随消息清空，天然不会出现过期残留值。

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ComposerSelectorButton } from "@/components/canvas/composer-shell";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { formatToken, type AgentUsageTotals } from "@/lib/zhiying/agent-usage";

const RING_RADIUS = 8;
const RING_VIEWBOX = 20;
const RING_CENTER = 10;
const RING_STROKE = 2.4;

export type AgentContextMeterProps = {
  /** 上一轮请求服务端报告的输入 Token；null/undefined = 未测量。 */
  usedTokens?: number | null;
  /** 当前模型目录的 contextWindowTokens；null/undefined = 窗口未知。 */
  maxTokens?: number | null;
  /** 本会话累计用量（Y3-PR1）；null = 尚无任何测量值。 */
  usage?: AgentUsageTotals | null;
  disabled?: boolean;
};

const compact = new Intl.NumberFormat("en", { notation: "compact" });
const full = new Intl.NumberFormat("zh-CN");

function UsageRing({ percent, className }: { percent: number | null; className?: string }) {
  const circumference = 2 * Math.PI * RING_RADIUS;
  const arc = percent == null ? 0 : Math.min(1, Math.max(0, percent)) * circumference;
  return (
    <svg viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`} className={cn("size-[18px] text-ink-muted", className)} role="img" aria-label="上下文用量环">
      <circle cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" stroke="currentColor" strokeWidth={RING_STROKE} opacity={0.22} />
      {arc > 0 ? (
        <circle
          cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" stroke="currentColor" strokeWidth={RING_STROKE}
          strokeDasharray={`${arc} ${circumference}`} strokeLinecap="round"
          style={{ transform: "rotate(-90deg)", transformOrigin: "center" }}
        />
      ) : null}
    </svg>
  );
}

export function AgentContextMeter({ usedTokens, maxTokens, usage, disabled }: AgentContextMeterProps) {
  const measured = typeof usedTokens === "number" && Number.isFinite(usedTokens) && usedTokens >= 0;
  const windowKnown = typeof maxTokens === "number" && Number.isFinite(maxTokens) && maxTokens > 0;
  const percent = measured && windowKnown ? usedTokens! / maxTokens! : null;
  const status = measured ? "已测量" : "尚未测量";

  const trigger = (
    <ComposerSelectorButton className="gap-1 px-1.5" aria-label="上下文用量" title="上下文用量" disabled={disabled} data-context-meter>
      <UsageRing percent={percent} />
      <span className="hidden text-[11px] text-ink-muted min-[380px]:inline">上下文</span>
    </ComposerSelectorButton>
  );

  return (
    <Popover>
      <PopoverTrigger render={trigger} />
      <PopoverContent side="top" align="end" sideOffset={8} className="w-80 gap-4 rounded-2xl p-4" data-context-popover>
        <div className="flex items-center justify-between gap-2">
          <p className="text-lg font-semibold text-ink">上下文用量</p>
          <span className="rounded-full bg-surface-hover px-2 py-0.5 text-[11px] font-semibold text-ink-soft">{status}</span>
        </div>
        <div>
          <p className="text-xs text-ink-muted">上次请求 · 输入 Token</p>
          <p className="mt-1 text-2xl font-semibold leading-7 text-ink">{measured ? `${full.format(usedTokens!)} Token` : "— Token"}</p>
        </div>
        <div data-session-usage>
          <p className="text-xs text-ink-muted">本会话累计</p>
          <p className="mt-1 text-xs leading-5 text-ink">
            {usage
              ? `输入 ${formatToken(usage.inputTokens, "compact")} · 输出 ${formatToken(usage.outputTokens, "compact")} · 缓存命中 ${formatToken(usage.cacheReadTokens, "compact")} · 缓存写入 ${formatToken(usage.cacheCreationTokens, "compact")}`
              : "尚无测量值"}
          </p>
          <p className="mt-1 text-[11px] leading-4 text-ink-floor">缓存口径：服务商报告的缓存命中 token</p>
        </div>
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-muted">上下文窗口占用</span>
            <span className="text-ink-soft">{percent != null ? `${Math.round(percent * 100)}%` : "未测量"}</span>
          </div>
          <Progress value={percent == null ? 0 : percent * 100} className="mt-2 h-1.5" />
        </div>
        <p className="text-xs leading-5 text-ink-muted">
          {measured
            ? "该值为上一轮请求模型报告的输入 Token（估算口径），不是下一次请求的预测。"
            : "发出一条消息后，这里显示上次请求的上下文输入。"}
        </p>
        <div className="border-t border-line-soft pt-3 text-xs leading-5 text-ink-floor">
          上下文窗口：{windowKnown ? `${compact.format(maxTokens!)} Token` : "未知"}<br />
          服务端报告值 · 不是计费 Token
        </div>
      </PopoverContent>
    </Popover>
  );
}
