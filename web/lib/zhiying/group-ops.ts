import type { NodeGroup, NodeGroupKind, WorkflowBox, WorkflowDocument, WorkflowNode, WorkflowNodeId, WorkflowPoint } from "./workflow-types";

/**
 * 组容器 ops（SR §3.2 / 方案 P2 U1）：组不是节点，成员关系是 NodeGroup.nodeIds 平面引用，
 * 组框由成员包围盒派生（GroupLayer 的 selectionBounds(members, 10)）。这里的「组框」
 * 一律指拖动起始时用户看到的框：被拖成员按拖动前位置计，松手后才按新成员关系重派生。
 */

/** 组框内衬：成员包围盒外扩 10px（与 GroupLayer 渲染同参，改动需同步）。 */
export const GROUP_FRAME_PADDING = 10;
/** 入组钳制的组内边距：新成员的并集必须收进组框向内 24px 的区域（basketikun snapNodesIntoGroup 同款）。 */
export const GROUP_INNER_PADDING = 24;

/** 一次拖拽提交里单个被移动节点的起点/落点（世界坐标左上角）。 */
export type GroupDropMove = { id: WorkflowNodeId; from: WorkflowPoint; to: WorkflowPoint };

/** 组语义；旧数据缺 kind 时按普通组处理。 */
export function nodeGroupKind(group: NodeGroup): NodeGroupKind | "normal" {
  return group.kind ?? "normal";
}

/** 分镜顺序派生：按 x 从左到右，同列再按 y 从上到下；纯函数，组创建时落进 group.order。 */
export function deriveStoryboardOrder(nodes: readonly WorkflowNode[]): WorkflowNodeId[] {
  return [...nodes]
    .sort((left, right) => left.box.x - right.box.x || left.box.y - right.box.y)
    .map((node) => node.id);
}

function unionBounds(boxes: readonly WorkflowBox[]): WorkflowBox | null {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function pointInRect(point: WorkflowPoint, rect: WorkflowBox) {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

function boxAtPosition(node: WorkflowNode, position: WorkflowPoint): WorkflowBox {
  return { x: position.x, y: position.y, width: node.box.width, height: node.box.height };
}

/** 拖动起始视角的组框：成员盒取拖动前位置（movedAtStart 覆盖），外扩 GROUP_FRAME_PADDING。 */
function groupFrameRect(group: NodeGroup, nodesById: ReadonlyMap<WorkflowNodeId, WorkflowNode>, movedAtStart: ReadonlyMap<WorkflowNodeId, WorkflowPoint>): WorkflowBox | null {
  const boxes: WorkflowBox[] = [];
  for (const id of group.nodeIds) {
    const node = nodesById.get(id);
    if (!node) continue;
    boxes.push(boxAtPosition(node, movedAtStart.get(id) ?? node.box));
  }
  const union = unionBounds(boxes);
  return union
    ? { x: union.x - GROUP_FRAME_PADDING, y: union.y - GROUP_FRAME_PADDING, width: union.width + GROUP_FRAME_PADDING * 2, height: union.height + GROUP_FRAME_PADDING * 2 }
    : null;
}

function groupOfNode(groups: readonly NodeGroup[], nodeId: WorkflowNodeId) {
  return groups.find((group) => group.nodeIds.includes(nodeId));
}

/**
 * 组籍清理：nodeIds 是平面引用，节点删除后引用即失效。单个/批量删除都过这里——
 * 清掉 removedIds 与已不存在的节点 id，空组一并移除。无组时原样返回。
 */
export function pruneGroupMemberships(workflow: WorkflowDocument, removedIds: ReadonlySet<WorkflowNodeId>): WorkflowDocument {
  if (!workflow.groups?.length) return workflow;
  const existingIds = new Set(workflow.nodes.map((node) => node.id));
  const groups = workflow.groups
    .map((group) => ({
      ...group,
      nodeIds: group.nodeIds.filter((id) => !removedIds.has(id) && existingIds.has(id)),
      ...(group.order ? { order: group.order.filter((id) => !removedIds.has(id) && existingIds.has(id)) } : {}),
    }))
    .filter((group) => group.nodeIds.length > 0);
  return { ...workflow, groups };
}

/**
 * 打组/预设建组的统一入口：组籍是平面单归属——新组成员先从既有组移出，
 * 被掏空的组一并移除，再追加新组。
 */
export function appendNodeGroup(workflow: WorkflowDocument, group: NodeGroup): WorkflowDocument {
  const memberSet = new Set(group.nodeIds);
  const existing = (workflow.groups ?? [])
    .map((item) => ({
      ...item,
      nodeIds: item.nodeIds.filter((id) => !memberSet.has(id)),
      ...(item.order ? { order: item.order.filter((id) => !memberSet.has(id)) } : {}),
    }))
    .filter((item) => item.nodeIds.length > 0);
  return { ...workflow, updatedAt: new Date().toISOString(), groups: [...existing, group] };
}

/** 组不可入组：全部成员都在被拖集合里的组（= 整组平移）既不是投放目标，其成员也不重组。 */
function fullyMovedGroupIds(groups: readonly NodeGroup[], movedIds: ReadonlySet<WorkflowNodeId>) {
  return new Set(groups.filter((group) => group.nodeIds.length > 0 && group.nodeIds.every((id) => movedIds.has(id))).map((group) => group.id));
}

/** 渲染序最上的组框（groups 数组靠后者 DOM 序更上）命中中心点 → 组 id；未命中 → null。 */
function hitGroupAtPoint(groups: readonly NodeGroup[], nodesById: ReadonlyMap<WorkflowNodeId, WorkflowNode>, movedAtStart: ReadonlyMap<WorkflowNodeId, WorkflowPoint>, fullyMoved: ReadonlySet<string>, center: WorkflowPoint): string | null {
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (fullyMoved.has(group.id)) continue;
    const frame = groupFrameRect(group, nodesById, movedAtStart);
    if (frame && pointInRect(center, frame)) return group.id;
  }
  return null;
}

/**
 * 拖动预览期的 drop-target 判定（basketikun findContainingGroupId 同族）：
 * 可重组的被拖节点（不属于整组平移中的组）的落点中心点落入组框 → 该组为目标；
 * 多组命中取渲染序最上。纯函数——手势层每帧调用，调用方自己节流/去重。
 */
export function findDropTargetGroupId(
  groups: readonly NodeGroup[],
  nodesById: ReadonlyMap<WorkflowNodeId, WorkflowNode>,
  moves: readonly GroupDropMove[],
): string | null {
  if (!groups.length || !moves.length) return null;
  const movedIds = new Set(moves.map((move) => move.id));
  const fullyMoved = fullyMovedGroupIds(groups, movedIds);
  const movedAtStart = new Map(moves.map((move) => [move.id, move.from] as const));
  const centers = moves
    .filter((move) => {
      const home = groupOfNode(groups, move.id);
      return !(home && fullyMoved.has(home.id));
    })
    .map((move) => {
      const node = nodesById.get(move.id);
      return node ? { x: move.to.x + node.box.width / 2, y: move.to.y + node.box.height / 2 } : null;
    })
    .filter((center): center is WorkflowPoint => Boolean(center));
  if (!centers.length) return null;
  for (const center of centers) {
    const hit = hitGroupAtPoint(groups, nodesById, movedAtStart, fullyMoved, center);
    if (hit) return hit;
  }
  return null;
}

/** 折叠/展开：只翻 collapsed 标志——成员引用与节点几何不动，展开后原样恢复。 */
export function setGroupCollapsed(workflow: WorkflowDocument, groupId: string, collapsed: boolean): WorkflowDocument {
  const groups = workflow.groups ?? [];
  if (!groups.some((group) => group.id === groupId && group.collapsed !== collapsed)) return workflow;
  return { ...workflow, updatedAt: new Date().toISOString(), groups: groups.map((group) => group.id === groupId ? { ...group, collapsed } : group) };
}

/** 解散组：只移除 NodeGroup 记录，成员节点原样保留（组不是节点）。 */
export function dissolveNodeGroup(workflow: WorkflowDocument, groupId: string): WorkflowDocument {
  const groups = workflow.groups ?? [];
  if (!groups.some((group) => group.id === groupId)) return workflow;
  return { ...workflow, updatedAt: new Date().toISOString(), groups: groups.filter((group) => group.id !== groupId) };
}

/** 组改名：空白标题不入账（保持原值）。 */
export function renameNodeGroup(workflow: WorkflowDocument, groupId: string, title: string): WorkflowDocument {
  const next = title.trim();
  const groups = workflow.groups ?? [];
  if (!next || !groups.some((group) => group.id === groupId && group.title !== next)) return workflow;
  return { ...workflow, updatedAt: new Date().toISOString(), groups: groups.map((group) => group.id === groupId ? { ...group, title: next } : group) };
}

/**
 * 松手提交：先落位，再按落点中心点对「拖动起始的组框」重算被拖节点的组归属——
 * 中心点在组框内 → 入组（追加 nodeIds），在组框外 → 移出；整组平移中的组成员保持不变。
 * 新入组成员做 24px 内边距钳制：同组新成员的落点并集超出起始组框内收 24px 的区域时
 * 整体平移收回（留在原组的成员不钳制——组框随成员派生外扩，位置按落点保留）。
 * 归属变更后空组移除；nodeIds 中的失效 id 顺带清掉。
 */
export function applyGroupDrop(workflow: WorkflowDocument, moves: readonly GroupDropMove[]): WorkflowDocument {
  const toById = new Map(moves.map((move) => [move.id, move.to] as const));
  const movedIds = new Set(moves.map((move) => move.id));
  let nodes = moves.length
    ? workflow.nodes.map((node) => {
        const to = toById.get(node.id);
        return to ? { ...node, box: { ...node.box, x: to.x, y: to.y } } : node;
      })
    : workflow.nodes;
  const groups = workflow.groups ?? [];
  if (!groups.length || !moves.length) {
    return { ...workflow, updatedAt: new Date().toISOString(), nodes };
  }

  const nodesById = new Map(nodes.map((node) => [node.id, node] as const));
  const fullyMoved = fullyMovedGroupIds(groups, movedIds);
  const movedAtStart = new Map(moves.map((move) => [move.id, move.from] as const));

  const assigned = new Map<WorkflowNodeId, string | null>();
  for (const move of moves) {
    const node = nodesById.get(move.id);
    if (!node) continue;
    const home = groupOfNode(groups, move.id);
    if (home && fullyMoved.has(home.id)) {
      assigned.set(move.id, home.id);
      continue;
    }
    const center = { x: move.to.x + node.box.width / 2, y: move.to.y + node.box.height / 2 };
    assigned.set(move.id, hitGroupAtPoint(groups, nodesById, movedAtStart, fullyMoved, center));
  }

  const joinersByGroup = new Map<string, WorkflowNodeId[]>();
  for (const move of moves) {
    const groupId = assigned.get(move.id);
    if (!groupId || groupOfNode(groups, move.id)?.id === groupId) continue;
    joinersByGroup.set(groupId, [...(joinersByGroup.get(groupId) ?? []), move.id]);
  }
  if (joinersByGroup.size) {
    const shifts = new Map<WorkflowNodeId, WorkflowPoint>();
    for (const [groupId, ids] of joinersByGroup) {
      const group = groups.find((item) => item.id === groupId)!;
      const frame = groupFrameRect(group, nodesById, movedAtStart);
      if (!frame) continue;
      const inner = {
        x: frame.x + GROUP_INNER_PADDING,
        y: frame.y + GROUP_INNER_PADDING,
        width: Math.max(0, frame.width - GROUP_INNER_PADDING * 2),
        height: Math.max(0, frame.height - GROUP_INNER_PADDING * 2),
      };
      const union = unionBounds(ids.map((id) => nodesById.get(id)!.box));
      if (!union) continue;
      const dx = union.width > inner.width
        ? inner.x - union.x
        : union.x < inner.x
          ? inner.x - union.x
          : union.x + union.width > inner.x + inner.width
            ? inner.x + inner.width - union.x - union.width
            : 0;
      const dy = union.height > inner.height
        ? inner.y - union.y
        : union.y < inner.y
          ? inner.y - union.y
          : union.y + union.height > inner.y + inner.height
            ? inner.y + inner.height - union.y - union.height
            : 0;
      if (dx || dy) for (const id of ids) shifts.set(id, { x: dx, y: dy });
    }
    if (shifts.size) {
      nodes = nodes.map((node) => {
        const shift = shifts.get(node.id);
        return shift ? { ...node, box: { ...node.box, x: node.box.x + shift.x, y: node.box.y + shift.y } } : node;
      });
    }
  }

  const nextGroups = groups
    .map((group) => ({
      ...group,
      nodeIds: [
        ...group.nodeIds.filter((id) => !movedIds.has(id) && nodesById.has(id)),
        ...moves.filter((move) => assigned.get(move.id) === group.id).map((move) => move.id),
      ],
    }))
    .filter((group) => group.nodeIds.length > 0)
    .map((group) => group.kind === "storyboard"
      ? {
          ...group,
          order: deriveStoryboardOrder(group.nodeIds.flatMap((id) => {
            const member = nodes.find((node) => node.id === id);
            return member ? [member] : [];
          })),
        }
      : group);
  return { ...workflow, updatedAt: new Date().toISOString(), nodes, groups: nextGroups };
}
