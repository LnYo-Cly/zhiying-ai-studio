"use client";

import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { nodeKindMeta } from "@/components/create/canvas/canvas-types";
import { skillIconUrl } from "@/components/agent/agent-skill-cards";
import { readSkillSnapshot } from "@/lib/zhiying/skill-config-nodes";

const SkillIcon = nodeKindMeta.skill.icon;

/**
 * skill 节点叶子（shared-contract §4）：技能库快照卡。skill 由技能库插入、
 * 不独立生成——produces=text，连线后经 skillContextText 作为提示词上下文
 * 生效。目录真源没有的字段（模板/版本/标签）缺失时不渲染、不编造。
 */
export function SkillNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const snapshot = readSkillSnapshot(node);

  if (!snapshot) {
    return (
      <div
        className="flex size-full flex-col items-center justify-center gap-3 bg-surface-app px-5 py-4"
        data-node-empty
        data-skill-node-leaf="empty"
      >
        <SkillIcon className="size-10 shrink-0 text-ink/10" aria-hidden="true" />
        <p className="text-center text-[13px] leading-5 text-ink-muted">
          连接到文本/图片节点后作为提示词上下文生效
        </p>
      </div>
    );
  }

  const icon = skillIconUrl(snapshot.iconAssetId);
  return (
    <div className="flex size-full flex-col gap-1.5 overflow-hidden bg-surface-app p-3" data-skill-node-leaf="ready">
      <div className="flex items-center gap-1.5">
        <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-surface-hover">
          {icon
            ? <img src={icon} alt="" className="size-full object-contain" />
            : <SkillIcon className="size-3.5 text-ink-muted" aria-hidden="true" />}
        </span>
        <span className="min-w-0 truncate text-[12px] font-semibold text-ink">{snapshot.name}</span>
        {snapshot.outputVersion ? (
          <span className="shrink-0 rounded bg-surface-hover px-1 py-0.5 text-[10px] tabular-nums text-ink-muted">
            v{snapshot.outputVersion}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1">
        <span className="truncate rounded bg-surface-hover px-1.5 py-0.5 text-[10px] text-ink-muted">
          {snapshot.category ?? "未分类"}
        </span>
        {typeof snapshot.priceCredits === "number" && snapshot.priceCredits > 0 ? (
          <span className="shrink-0 text-[10px] text-ink-floor">≈{snapshot.priceCredits} 积分/次</span>
        ) : null}
      </div>

      {snapshot.description ? (
        <p className="line-clamp-2 text-[11px] leading-4 text-ink-soft">{snapshot.description}</p>
      ) : null}

      {snapshot.template ? (
        <p className="line-clamp-2 rounded-md bg-surface-deep px-2 py-1 text-[10px] leading-4 text-ink-floor">
          {snapshot.template}
        </p>
      ) : null}

      {snapshot.tags.length ? (
        <div className="flex flex-wrap gap-1">
          {snapshot.tags.map((tag) => (
            <span key={tag} className="rounded bg-surface-hover px-1 py-0.5 text-[10px] text-ink-floor">{tag}</span>
          ))}
        </div>
      ) : null}

      <p className="mt-auto text-[10px] text-ink-floor">连线后作为提示词上下文，不独立生成</p>
    </div>
  );
}
