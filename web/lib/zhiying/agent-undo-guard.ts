import type { WorkspaceSnapshot } from "./workspace-ops";

/**
 * 一笔 Agent 撤销快照的「应用记录」：applied 是应用后写进 state 的对象，base 是应用前的活对象。
 * 撤销会整画布替换回快照，所以只在画布自应用后未再变动（对象身份不变）时才安全；
 * 否则用户之后的编辑会被静默覆盖。刷新后从 localStorage 读回的快照没有记录，不可直接撤销。
 */
export type AgentUndoMark = { applied: WorkspaceSnapshot; base: WorkspaceSnapshot };

export function isUntouchedSince(mark: AgentUndoMark | undefined, current: WorkspaceSnapshot): boolean {
  return !!mark && mark.applied.workflow === current.workflow && mark.applied.worldbook === current.worldbook;
}

/**
 * 撤销栈顶后，下一笔的「应用后状态」就是刚还原出的画布——前提是栈顶应用时的 base
 * 正是下一笔的 applied（两笔之间没有别的编辑）。成立则返回下一笔的新记录，否则不可撤销。
 */
export function carryMarkBelow(
  top: AgentUndoMark | undefined,
  below: AgentUndoMark | undefined,
  restored: WorkspaceSnapshot,
): AgentUndoMark | undefined {
  if (!top || !below) return undefined;
  const contiguous = top.base.workflow === below.applied.workflow && top.base.worldbook === below.applied.worldbook;
  return contiguous ? { applied: restored, base: below.base } : undefined;
}
