"use client";

import { Button } from "@/components/ui/button";
import type { ProjectMember } from "@/lib/zhiying/project-members-api";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  SHOT_PROGRESS_LABELS,
  SHOT_PROGRESS_STATUSES,
  takeShotClaimPatch,
  type ShotClaimFilter,
  type ShotClaimPatch,
  type ShotClaimSummary,
  type ShotClaimUser,
  type ShotProgressStatus,
} from "@/lib/zhiying/shot-claim";
import type { StoryboardItem } from "./storyboard-data";

/** 故事板认领控制的宿主能力（当前用户、可指派成员、只读、写回通道）。 */
export type StoryboardClaimControls = {
  currentUser?: ShotClaimUser | null;
  members?: readonly ProjectMember[];
  readOnly?: boolean;
  onPatch: (nodeId: WorkflowNodeId, patch: ShotClaimPatch) => void;
};

const OWNER_FILTERS = [
  { id: "all", label: "全部" },
  { id: "mine", label: "我认领的" },
  { id: "unclaimed", label: "未认领" },
] as const;

export function StoryboardClaimFilterBar({ filter, onFilterChange, summary }: {
  filter: ShotClaimFilter;
  onFilterChange: (next: ShotClaimFilter) => void;
  summary: ShotClaimSummary;
}) {
  return (
    <div data-storyboard-claim-bar className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-line-soft bg-surface-panel/85 px-3 py-2">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="按归属筛选镜头">
        {OWNER_FILTERS.map((option) => (
          <Chip
            key={option.id}
            active={filter.owner === option.id}
            data-claim-owner={option.id}
            onClick={() => onFilterChange({ ...filter, owner: option.id })}
          >
            {option.label}
          </Chip>
        ))}
      </div>
      <span className="h-4 w-px bg-line-soft" aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="按进度筛选镜头">
        <Chip active={filter.status === "all"} data-claim-status="all" onClick={() => onFilterChange({ ...filter, status: "all" })}>
          全部状态<span className="ml-0.5 tabular-nums opacity-70">{summary.totalNodes}</span>
        </Chip>
        {SHOT_PROGRESS_STATUSES.map((status) => (
          <Chip
            key={status}
            active={filter.status === status}
            data-claim-status={status}
            onClick={() => onFilterChange({ ...filter, status })}
          >
            {SHOT_PROGRESS_LABELS[status]}<span className="ml-0.5 tabular-nums opacity-70">{summary.byStatus[status]}</span>
          </Chip>
        ))}
      </div>
      <p className="ml-auto text-[11px] font-semibold tabular-nums text-ink-muted" data-claim-overview>
        已认领 {summary.claimedNodes} / {summary.totalNodes} · 已完成 {summary.byStatus.done}
      </p>
    </div>
  );
}

export function StoryboardItemClaimRow({ item, controls }: { item: StoryboardItem; controls: StoryboardClaimControls }) {
  const claim = item.shotClaim ?? null;
  const disabled = Boolean(controls.readOnly || item.locked);
  const me = controls.currentUser ?? null;
  const assigneeLabel = claim?.assigneeName ?? (claim?.assigneeId ? "已指派成员" : undefined);
  const mine = Boolean(me && claim?.assigneeId === me.userId);
  // 只列可认领成员：viewer 不能承担制作，owner/editor 才出现在指派下拉里。
  const claimable = (controls.members ?? []).filter((member) => member.role === "owner" || member.role === "editor");
  const patch = (next: ShotClaimPatch) => controls.onPatch(item.nodeId, next);

  return (
    <div
      data-storyboard-claim-row={item.nodeId}
      className="flex flex-wrap items-center gap-1.5 rounded-md border border-line-soft bg-surface-hover/40 px-2 py-1.5"
    >
      <span
        data-claim-badge
        className={`max-w-[9rem] truncate rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${mine ? "border-canvas-emphasis/45 bg-canvas-emphasis/15 text-ink" : assigneeLabel ? "border-line-soft bg-surface-hover text-ink" : "border-dashed border-line-soft text-ink-floor"}`}
        title={assigneeLabel ? `认领人：${assigneeLabel}` : "未认领"}
      >
        {assigneeLabel ? `@${assigneeLabel}` : "未认领"}
      </span>
      <span className="rounded-full bg-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
        {SHOT_PROGRESS_LABELS[claim?.status ?? "todo"]}
      </span>
      {me && !claim?.assigneeId ? (
        <Button
          type="button" size="sm" variant="ghost" data-claim-action="take"
          className="h-6 px-1.5 text-[10px] text-ink-muted hover:text-ink"
          aria-label={`认领镜头：${item.title}`} disabled={disabled}
          onClick={() => patch(takeShotClaimPatch(claim, me))}
        >认领</Button>
      ) : null}
      {mine ? (
        <Button
          type="button" size="sm" variant="ghost" data-claim-action="release"
          className="h-6 px-1.5 text-[10px] text-ink-muted hover:text-ink"
          aria-label={`释放镜头：${item.title}`} disabled={disabled}
          onClick={() => patch({ assigneeId: null, assigneeName: null })}
        >释放</Button>
      ) : null}
      {claimable.length ? (
        <select
          aria-label="指派成员" data-claim-assignee disabled={disabled}
          className="h-6 max-w-[8rem] shrink rounded border border-line-soft bg-surface-input px-1 text-[10px] text-ink outline-none disabled:opacity-60"
          value={claim?.assigneeId ?? ""}
          onChange={(event) => {
            const member = claimable.find((item) => item.userId === event.target.value);
            patch(member
              ? { assigneeId: member.userId, assigneeName: member.displayName || member.email }
              : { assigneeId: null, assigneeName: null });
          }}
        >
          <option value="">未指派</option>
          {claimable.map((member) => <option key={member.userId} value={member.userId}>{member.displayName || member.email}</option>)}
        </select>
      ) : null}
      <select
        aria-label="镜头进度" data-claim-status-select disabled={disabled}
        className="ml-auto h-6 shrink-0 rounded border border-line-soft bg-surface-input px-1 text-[10px] text-ink outline-none disabled:opacity-60"
        value={claim?.status ?? "todo"}
        onChange={(event) => patch({ status: event.target.value as ShotProgressStatus })}
      >
        {SHOT_PROGRESS_STATUSES.map((status) => <option key={status} value={status}>{SHOT_PROGRESS_LABELS[status]}</option>)}
      </select>
    </div>
  );
}

function Chip({ active, onClick, children, ...rest }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
} & Record<`data-claim-${string}`, string>) {
  return (
    <Button
      type="button" size="sm" variant={active ? "secondary" : "ghost"} aria-pressed={active}
      className="h-6 rounded-full px-2 text-[10px] font-semibold text-ink-muted aria-pressed:text-ink"
      onClick={onClick} {...rest}
    >{children}</Button>
  );
}
