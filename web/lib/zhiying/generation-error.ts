/**
 * 生成失败文案归一：后端 errorDetails 常含 Java 异常链（java.lang.* /
 * ai4j 包名 + requestId），不适合直接糊给用户。这里拆成「用户可读摘要 +
 * 原文技术详情」，摘要面向恢复动作，原文收进可展开详情。
 */
export type FriendlyGenerationError = { summary: string; detail: string };

const TECHNICAL_MARKERS = /(\b[a-zA-Z_$][\w$]*(\.[a-zA-Z_$][\w$]*){2,}\b|Exception|Error:|request id|requestId|\bat\s+[\w.$]+\()/i;

const RULES: { test: RegExp; summary: string }[] = [
  { test: /queue is full|队列已满/i, summary: "生成队列已满，请稍后重试" },
  { test: /insufficient|credit|quota|余额|积分不足/i, summary: "积分不足，请充值后重试" },
  { test: /401|unauthorized|forbidden|403|未授权|无权限/i, summary: "登录状态已失效，请刷新后重试" },
  { test: /timeout|timed out|超时/i, summary: "生成超时，请重试" },
  { test: /cancelled|canceled|已取消/i, summary: "生成已取消" },
  { test: /provider|upstream|AiServerError|服务不可用|unavailable/i, summary: "模型服务暂时不可用，请稍后重试" },
  { test: /network|ECONNREFUSED|fetch failed|网络/i, summary: "网络连接异常，请检查网络后重试" },
];

export function friendlyGenerationError(raw: string | undefined | null): FriendlyGenerationError {
  const detail = (raw ?? "").trim() || "生成失败";
  const matched = RULES.find((rule) => rule.test.test(detail));
  if (matched) return { summary: matched.summary, detail };
  if (TECHNICAL_MARKERS.test(detail)) return { summary: "生成服务异常，请稍后重试", detail };
  return { summary: detail, detail };
}
