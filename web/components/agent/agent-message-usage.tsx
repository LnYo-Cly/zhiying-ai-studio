// Y3-PR1 每条 assistant 消息底部的用量快照：输入 / 输出 / 缓存命中 / 缓存写入。
// 口径固定为「服务商报告的缓存命中 token」；未测量显示「—」，绝不补 0。
// 积分徽标只显示本回合真实扣费（BYOK / 截断 / 0 积分不显示）。

import { Badge } from "@/components/ui/badge";
import { formatToken } from "@/lib/zhiying/agent-usage";

export type AgentMessageUsageProps = {
  tokenInput?: number | null;
  tokenOutput?: number | null;
  cacheReadTokens?: number | null;
  cacheCreationTokens?: number | null;
  creditsCharged?: number | null;
};

export function AgentMessageUsage({
  tokenInput,
  tokenOutput,
  cacheReadTokens,
  cacheCreationTokens,
  creditsCharged,
}: AgentMessageUsageProps) {
  const measured = [tokenInput, tokenOutput, cacheReadTokens, cacheCreationTokens]
    .some((value) => typeof value === "number" && Number.isFinite(value));
  const credits = typeof creditsCharged === "number" && creditsCharged > 0 ? creditsCharged : null;
  if (!measured && !credits) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-muted" data-message-usage>
      {measured ? (
        <>
          <span>输入 {formatToken(tokenInput)}</span>
          <span aria-hidden="true">·</span>
          <span>输出 {formatToken(tokenOutput)}</span>
          <span aria-hidden="true">·</span>
          <span title="服务商报告的缓存命中 token">缓存命中 {formatToken(cacheReadTokens)}</span>
          <span aria-hidden="true">·</span>
          <span title="服务商报告的缓存写入 token">缓存写入 {formatToken(cacheCreationTokens)}</span>
        </>
      ) : null}
      {credits ? (
        <Badge variant="outline" className="text-[10px] font-normal" data-credits-badge>
          本回合 -{credits} 积分 · 按次计费
        </Badge>
      ) : null}
    </div>
  );
}
