"use client";

export interface NodePlaceholderPanelProps {
  /** 节点中文名 */
  title: string;
  /** 一句话能力说明 */
  description: string;
  /** 主操作文案；省略则不渲染操作区（例如内容在画布上直接编辑、此处无主操作）。 */
  actionLabel?: string;
  /** 连线提示，告诉用户先接什么上游 */
  hint?: string;
  /** 能力已可用时给真实回调：按钮启用且不显示「即将就绪」（如成片节点 → 剪辑页签）。 */
  onAction?: () => void;
}

/**
 * 知影自有：用于已注册但生成能力随 G0→M1 逐步接入的节点类型。
 * 给出明确的交互入口与连线引导，而非空白。
 */
export function NodePlaceholderPanel({ title, description, actionLabel, hint, onAction }: NodePlaceholderPanelProps) {
  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex flex-col gap-1.5">
        <span className="w-fit rounded bg-surface-card px-1.5 py-0.5 text-[10px] font-bold text-ink-muted">{title}</span>
        <p className="text-[13px] leading-5 text-ink-soft">{description}</p>
      </div>
      {hint ? <p className="rounded-lg border border-line-soft bg-surface-deep px-3 py-2 text-[12px] text-ink-muted">{hint}</p> : null}
      {actionLabel ? (
        <div className="mt-auto">
          <button
            type="button"
            disabled={!onAction}
            onClick={onAction}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line-soft px-4 py-2.5 text-[13px] font-medium ${onAction ? "bg-surface-node text-ink hover:bg-surface-hover" : "bg-surface-node text-ink-floor"}`}
          >
            {actionLabel}{onAction ? "" : "（即将就绪）"}
          </button>
          {onAction ? null : <p className="mt-2 text-center text-[11px] text-ink-floor">生成能力将在模型接入后启用</p>}
        </div>
      ) : null}
    </div>
  );
}
