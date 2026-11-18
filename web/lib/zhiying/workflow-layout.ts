import type { WorkflowBox, WorkflowDocument, WorkflowNodeId, WorkflowNode } from "./workflow-types";
import { getTextContentPlainText } from "./workflow-rich-text";
import { getWorkflowNode, getWorkflowVisibleNodes } from "./workflow-graph";
import { migrateLegacyMediaBoxes } from "./workflow-media-box";

export function migrateWorkflowCanvasLayout(workflow: WorkflowDocument) {
  let next = workflow;
  let changed = false;
  const nodes = next.nodes.map((node) => {
    if (node.kind !== "text") return node;
    // LibTV §11.8: legacy 176x190 text nodes migrate to the 350px-wide layout.
    if (node.box.width === 176 && node.box.height === 190) {
      changed = true;
      const hasText = Boolean(getTextContentPlainText(node.content).trim());
      return {
        ...node,
        box: {
          ...node.box,
          width: 350,
          height: hasText ? 200 : 350,
        },
      };
    }
    // LibTV §11.8: a text node that has been opened in the rich text editor at
    // least once collapses to the ~350x200 "soft empty" state when the rich
    // text body is empty, instead of returning to the 350x350 try-actions
    // empty state. Idempotent: a node already at 350x200 is left alone.
    if (
      node.config?.textEditorOpened === true &&
      node.box.width === 350 &&
      node.box.height === 350 &&
      !getTextContentPlainText(node.content).trim()
    ) {
      changed = true;
      return {
        ...node,
        box: {
          ...node.box,
          height: 200,
        },
      };
    }
    return node;
  });
  if (changed) next = { ...next, nodes };
  const mediaMigrated = migrateLegacyMediaBoxes(next);
  return mediaMigrated;
}

/**
 * Marks a text node as having had its TipTap editor opened at least once.
 * Per LibTV §11.8, opening the editor collapses the card from the 350x350
 * try-actions empty state into the ~350x200 edit/soft-empty height — the same
 * height LibTV uses for non-empty text content. This helper stamps the
 * `textEditorOpened` flag onto `node.config` and resizes the box immediately
 * when needed, so the visual transition matches the live product on the same
 * tick. Idempotent.
 */
export function markTextEditOpened(workflow: WorkflowDocument, nodeId: WorkflowNodeId): WorkflowDocument {
  const node = getWorkflowNode(workflow, nodeId);
  if (!node || node.kind !== "text") return workflow;
  const nextConfig = { ...node.config, textEditorOpened: true };
  const nextBox = node.box.width === 350 && node.box.height === 350
    ? { ...node.box, height: 200 }
    : node.box;
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((current) => current.id === nodeId
      ? { ...current, config: nextConfig, box: nextBox }
      : current),
  };
}

// LibTV §11.6 "整理画布": deterministic left-to-right layered auto-layout.
// Smallest graph-aware spacing constants — shared by the helpers and their test.
const ORGANIZE_COLUMN_GAP = 96;
const ORGANIZE_ROW_GAP = 48;
/** 连通分量之间的纵向间距：比层内行距更大，读起来是两块独立排版。 */
const ORGANIZE_BAND_GAP = ORGANIZE_ROW_GAP * 1.5;
/** 与锁定节点之间的最小留白。 */
const ORGANIZE_AVOID_GAP = ORGANIZE_ROW_GAP;

export interface OrganizeWorkflowCanvasLayoutOptions {
  columnGap?: number;
  rowGap?: number;
  originX?: number;
  originY?: number;
}

/** 一条排版带（一个连通分量或一段孤立节点网格）；坐标相对带左上角。 */
interface LayoutBand {
  boxes: Map<WorkflowNodeId, { x: number; y: number }>;
  width: number;
  height: number;
}

/**
 * Deterministic layered graph layout for the visible workflow nodes.
 *
 * The layout follows the Sugiyama-framework recipe adapted for the canvas:
 *
 * 1. **Pinning** — `locked` nodes are user-fixed obstacles: their `box` is
 *    never rewritten; other nodes are kept clear of them.
 * 2. **Partition** — unlocked nodes are split by *undirected* connectivity
 *    into connected components (sorted by their original bounding box `minY`
 *    then `minX`); unlocked nodes without an unlocked neighbour are
 *    *isolated* and laid out separately so they never collapse into the same
 *    single column as layer-0 sources.
 * 3. **Layering** — each component is layered independently via longest-path
 *    topological sort (Kahn's). Upstream is always left of downstream. Cycles
 *    get a safe fallback layer.
 * 4. **Ordering** — within each layer, nodes are re-ordered by the barycenter
 *    heuristic (average position of neighbours in the adjacent layer) across
 *    alternating down/up sweeps. Ties are broken by the node's original
 *    spatial Y then X, yielding a stable, crossing-reducing order.
 * 5. **Placement** — components are stacked vertically as bands (separated by
 *    `rowGap * 1.5`); inside a band layers run left-to-right and nodes in each
 *    layer are stacked top-to-bottom, centered around the band midpoint. A
 *    band that would collide with a pinned node is pushed straight down until
 *    the gap is clear (the smallest deterministic escape). Isolated nodes form
 *    a spatially-sorted grid as the last band.
 *
 * The function is pure and deterministic: the same input always yields the
 * same output, and re-running it on its own result is a no-op. It only
 * rewrites `box.x`/`box.y`; sizes, content, config, ids, edges, schema, the
 * `start`/`end` hidden anchors, lock flags and infinite-canvas world
 * coordinates are all preserved. A no-visible-node input returns the same
 * reference untouched (no dirty fingerprint churn).
 */
export function organizeWorkflowCanvasLayout(
  workflow: WorkflowDocument,
  options: OrganizeWorkflowCanvasLayoutOptions = {},
): WorkflowDocument {
  const columnGap = options.columnGap ?? ORGANIZE_COLUMN_GAP;
  const rowGap = options.rowGap ?? ORGANIZE_ROW_GAP;
  const originX = options.originX ?? 0;
  const originY = options.originY ?? 0;

  const visibleNodes = getWorkflowVisibleNodes(workflow);
  if (visibleNodes.length === 0) return workflow;

  const visibleIds = new Set(visibleNodes.map((node) => node.id));
  const nodeByVisibleId = new Map(visibleNodes.map((node) => [node.id, node] as const));
  const workflowOrder = new Map<WorkflowNodeId, number>();
  workflow.nodes.forEach((node, index) => workflowOrder.set(node.id, index));

  // Build adjacency among visible nodes only (skip self-loops and hidden anchors).
  const incoming = new Map<WorkflowNodeId, Set<WorkflowNodeId>>();
  const outgoing = new Map<WorkflowNodeId, Set<WorkflowNodeId>>();
  for (const node of visibleNodes) {
    incoming.set(node.id, new Set());
    outgoing.set(node.id, new Set());
  }
  for (const edge of workflow.edges) {
    const sourceId = edge.source.nodeId;
    const targetId = edge.target.nodeId;
    if (sourceId === targetId || !visibleIds.has(sourceId) || !visibleIds.has(targetId)) continue;
    incoming.get(targetId)!.add(sourceId);
    outgoing.get(sourceId)!.add(targetId);
  }

  // Locked nodes are obstacles: their box never changes, everything else flows around.
  const pinnedBoxes: WorkflowBox[] = [];
  const movableIds = new Set<WorkflowNodeId>();
  for (const node of visibleNodes) {
    if (node.locked === true) pinnedBoxes.push(node.box);
    else movableIds.add(node.id);
  }

  // Undirected adjacency restricted to movable nodes: an edge to a locked node
  // does not make a node part of a movable component (the locked end stays put).
  const movableNeighbors = new Map<WorkflowNodeId, Set<WorkflowNodeId>>();
  Array.from(movableIds).forEach(id => movableNeighbors.set(id, new Set()));
  Array.from(movableIds).forEach(id => {
    Array.from(outgoing.get(id)!).forEach(targetId => {
      if (!movableIds.has(targetId)) return;
      movableNeighbors.get(id)!.add(targetId);
      movableNeighbors.get(targetId)!.add(id);
    });
  });
  const linkedIds = new Set<WorkflowNodeId>();
  Array.from(movableIds).forEach(id => {
    if (movableNeighbors.get(id)!.size > 0) linkedIds.add(id);
  });

  const bands: LayoutBand[] = collectLayoutComponents(linkedIds, movableNeighbors, nodeByVisibleId)
    .map((component) => layoutComponentBand(component, incoming, outgoing, nodeByVisibleId, workflowOrder, columnGap, rowGap));
  const isolatedNodes = visibleNodes.filter((node) => movableIds.has(node.id) && !linkedIds.has(node.id));
  if (isolatedNodes.length > 0) bands.push(layoutIsolatedBand(isolatedNodes, columnGap, rowGap));
  if (bands.length === 0) return workflow;

  // Stack bands top-to-bottom; a band colliding with a pinned box slides down
  // until it clears. Whole-band shifting keeps band order and idempotency.
  const nextBoxes = new Map<WorkflowNodeId, WorkflowBox>();
  let cursorY = originY;
  bands.forEach((band, index) => {
    const top = cursorY + avoidPinnedShift(band, originX, cursorY, pinnedBoxes);
    Array.from(band.boxes).forEach(([id, local]) => {
      nextBoxes.set(id, { ...nodeByVisibleId.get(id)!.box, x: originX + local.x, y: top + local.y });
    });
    cursorY = top + band.height + (index === bands.length - 1 ? 0 : ORGANIZE_BAND_GAP);
  });

  const nodes = workflow.nodes.map((node) => {
    const next = nextBoxes.get(node.id);
    return next ? { ...node, box: next } : node;
  });
  const changed = nodes.some((node, index) => {
    const previous = workflow.nodes[index];
    return node.box.x !== previous.box.x || node.box.y !== previous.box.y;
  });
  return changed ? { ...workflow, nodes } : workflow;
}

/** 按原始空间顺序（Y 后 X）比较两个可见节点，作为稳定的种子排序。 */
function compareSpatial(nodeByVisibleId: ReadonlyMap<WorkflowNodeId, WorkflowNode>) {
  return (a: WorkflowNodeId, b: WorkflowNodeId) => {
    const boxA = nodeByVisibleId.get(a)!.box;
    const boxB = nodeByVisibleId.get(b)!.box;
    const dy = boxA.y - boxB.y;
    return Math.abs(dy) > 1e-9 ? dy : boxA.x - boxB.x;
  };
}

/**
 * Splits the unlocked nodes into undirected connected components, ordered by
 * each component's original bounding box `minY` then `minX` so the vertical
 * band order follows what the user already saw on the canvas.
 */
function collectLayoutComponents(
  ids: ReadonlySet<WorkflowNodeId>,
  neighbors: ReadonlyMap<WorkflowNodeId, ReadonlySet<WorkflowNodeId>>,
  nodeByVisibleId: ReadonlyMap<WorkflowNodeId, WorkflowNode>,
): WorkflowNodeId[][] {
  const remaining = new Set(ids);
  const components: WorkflowNodeId[][] = [];
  const spatial = compareSpatial(nodeByVisibleId);
  for (const seed of [...ids].sort(spatial)) {
    if (!remaining.has(seed)) continue;
    remaining.delete(seed);
    const component: WorkflowNodeId[] = [];
    const queue: WorkflowNodeId[] = [seed];
    while (queue.length > 0) {
      const id = queue.shift()!;
      component.push(id);
      for (const neighborId of neighbors.get(id) ?? []) {
        if (!remaining.has(neighborId)) continue;
        remaining.delete(neighborId);
        queue.push(neighborId);
      }
    }
    components.push(component);
  }

  const topOf = (component: WorkflowNodeId[]) => Math.min(...component.map((id) => nodeByVisibleId.get(id)!.box.y));
  const leftOf = (component: WorkflowNodeId[]) => Math.min(...component.map((id) => nodeByVisibleId.get(id)!.box.x));
  return components.sort((a, b) => {
    const dy = topOf(a) - topOf(b);
    return Math.abs(dy) > 1e-9 ? dy : leftOf(a) - leftOf(b);
  });
}

/** Counts how many of `neighbors` belong to `members`. */
function countMembers(neighbors: ReadonlySet<WorkflowNodeId>, members: ReadonlySet<WorkflowNodeId>): number {
  let count = 0;
  for (const id of neighbors) {
    if (members.has(id)) count += 1;
  }
  return count;
}

/**
 * Lays one connected component out as a standalone band: longest-path layering
 * over the component's own edges, barycenter ordering, then layer-by-layer
 * placement starting at the band's top-left corner.
 */
function layoutComponentBand(
  component: readonly WorkflowNodeId[],
  incoming: ReadonlyMap<WorkflowNodeId, ReadonlySet<WorkflowNodeId>>,
  outgoing: ReadonlyMap<WorkflowNodeId, ReadonlySet<WorkflowNodeId>>,
  nodeByVisibleId: ReadonlyMap<WorkflowNodeId, WorkflowNode>,
  workflowOrder: ReadonlyMap<WorkflowNodeId, number>,
  columnGap: number,
  rowGap: number,
): LayoutBand {
  const members = new Set(component);
  const boxOf = (id: WorkflowNodeId) => nodeByVisibleId.get(id)!.box;
  const orderOf = (id: WorkflowNodeId) => workflowOrder.get(id) ?? Number.MAX_SAFE_INTEGER;

  // Kahn's longest-path layering, seeded in workflow insertion order for determinism.
  const layer = new Map<WorkflowNodeId, number>();
  const remainingInDegree = new Map<WorkflowNodeId, number>();
  for (const id of component) {
    const degree = countMembers(incoming.get(id)!, members);
    remainingInDegree.set(id, degree);
    if (degree === 0) layer.set(id, 0);
  }
  const queue = component.filter((id) => remainingInDegree.get(id) === 0).sort((a, b) => orderOf(a) - orderOf(b));
  const processed = new Set<WorkflowNodeId>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    processed.add(id);
    const currentLayer = layer.get(id) ?? 0;
    for (const targetId of outgoing.get(id)!) {
      if (!members.has(targetId)) continue;
      layer.set(targetId, Math.max(layer.get(targetId) ?? 0, currentLayer + 1));
      const next = (remainingInDegree.get(targetId) ?? 1) - 1;
      remainingInDegree.set(targetId, next);
      if (next === 0) queue.push(targetId);
    }
  }
  // Cycle fallback: place one layer past the highest-layered predecessor.
  for (const id of component) {
    if (processed.has(id)) continue;
    let best = -1;
    for (const sourceId of incoming.get(id)!) {
      if (!members.has(sourceId)) continue;
      const value = layer.get(sourceId);
      if (value !== undefined && value > best) best = value;
    }
    layer.set(id, best + 1);
  }

  const maxLayer = component.reduce((max, id) => Math.max(max, layer.get(id) ?? 0), 0);
  const layers: WorkflowNodeId[][] = Array.from({ length: maxLayer + 1 }, () => []);
  // Seed each layer by original spatial position (Y, then X) for a stable,
  // visually meaningful starting order before barycenter refinement.
  for (const id of [...component].sort(compareSpatial(nodeByVisibleId))) {
    layers[layer.get(id) ?? 0].push(id);
  }

  // Barycenter sweeps: alternate downward (predecessor-driven) and upward
  // (successor-driven) passes to minimise edge crossings.
  const sweeps = 24;
  for (let iteration = 0; iteration < sweeps; iteration += 1) {
    for (let l = 1; l <= maxLayer; l += 1) {
      layers[l] = orderByNeighborBarycenter(layers[l], layers[l - 1], incoming, nodeByVisibleId);
    }
    for (let l = maxLayer - 1; l >= 0; l -= 1) {
      layers[l] = orderByNeighborBarycenter(layers[l], layers[l + 1], outgoing, nodeByVisibleId);
    }
  }

  // Coordinate assignment: X advances by layer width; Y stacks within each
  // layer, centered around the vertical midpoint of the tallest layer.
  const layerHeights = layers.map((ids) =>
    ids.reduce((sum, id) => sum + boxOf(id).height, 0)
    + Math.max(0, ids.length - 1) * rowGap,
  );
  const height = layerHeights.length > 0 ? Math.max(...layerHeights) : 0;
  const centerY = height / 2;
  const boxes = new Map<WorkflowNodeId, { x: number; y: number }>();
  let cursorX = 0;
  for (let index = 0; index < layers.length; index += 1) {
    const ids = layers[index];
    const layerWidth = ids.reduce((max, id) => Math.max(max, boxOf(id).width), 0);
    let cursorY = centerY - layerHeights[index] / 2;
    for (const id of ids) {
      boxes.set(id, { x: cursorX, y: cursorY });
      cursorY += boxOf(id).height + rowGap;
    }
    cursorX += layerWidth + columnGap;
  }
  return { boxes, width: Math.max(0, cursorX - columnGap), height };
}

/** 孤立节点：按原始空间顺序铺成近方形网格，作为最后一条排版带。 */
function layoutIsolatedBand(nodes: readonly WorkflowNode[], columnGap: number, rowGap: number): LayoutBand {
  // Preserve relative spatial order: sort by original Y, then X.
  const sorted = [...nodes].sort((a, b) => {
    const dy = a.box.y - b.box.y;
    return Math.abs(dy) > 1e-9 ? dy : a.box.x - b.box.x;
  });

  const columns = Math.max(1, Math.ceil(Math.sqrt(sorted.length)));
  const rowCount = Math.ceil(sorted.length / columns);

  // Pre-compute per-column widths and per-row heights so variable-size nodes
  // never overlap in the grid.
  const columnWidths = new Array<number>(columns).fill(0);
  const rowHeights = new Array<number>(rowCount).fill(0);
  sorted.forEach((node, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    columnWidths[col] = Math.max(columnWidths[col], node.box.width);
    rowHeights[row] = Math.max(rowHeights[row], node.box.height);
  });

  const columnX = [0];
  for (let c = 0; c < columns - 1; c += 1) columnX.push(columnX[c] + columnWidths[c] + columnGap);
  const rowY = [0];
  for (let r = 0; r < rowCount - 1; r += 1) rowY.push(rowY[r] + rowHeights[r] + rowGap);

  const boxes = new Map<WorkflowNodeId, { x: number; y: number }>();
  sorted.forEach((node, index) => {
    boxes.set(node.id, { x: columnX[index % columns], y: rowY[Math.floor(index / columns)] });
  });

  const width = columnX[columns - 1] + columnWidths[columns - 1];
  const height = rowY[rowCount - 1] + rowHeights[rowCount - 1];
  return { boxes, width, height };
}

/** 矩形相交（含 `gap` 留白）；锁定节点周围的留白比照此判定。 */
function overlapsBox(a: { x: number; y: number; width: number; height: number }, b: WorkflowBox, gap: number) {
  return a.x < b.x + b.width + gap
    && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap
    && a.y + a.height + gap > b.y;
}

/**
 * 返回把整条带从 `top` 下移多少才能避开所有锁定节点（零重叠 + 留白）。
 * 只向下平移：保持分量上下次序，二次整理得到同一结果（幂等）。
 */
function avoidPinnedShift(
  band: LayoutBand,
  left: number,
  top: number,
  pinnedBoxes: readonly WorkflowBox[],
): number {
  let shift = 0;
  for (let guard = 0; guard <= pinnedBoxes.length; guard += 1) {
    const bandBox = { x: left, y: top + shift, width: band.width, height: band.height };
    const hit = pinnedBoxes.find((pinned) => overlapsBox(bandBox, pinned, ORGANIZE_AVOID_GAP));
    if (!hit) return shift;
    shift = Math.max(shift, hit.y + hit.height + ORGANIZE_AVOID_GAP - top);
  }
  return shift;
}

/**
 * Re-orders a single layer by the barycenter (average index) of its nodes'
 * neighbours in an adjacent layer. Nodes whose neighbours are all outside the
 * reference layer keep their current position; ties are broken by original
 * spatial Y then original index, guaranteeing deterministic output.
 */
function orderByNeighborBarycenter(
  currentLayer: WorkflowNodeId[],
  neighborLayer: WorkflowNodeId[],
  neighborMap: ReadonlyMap<WorkflowNodeId, ReadonlySet<WorkflowNodeId>>,
  nodeByVisibleId: ReadonlyMap<WorkflowNodeId, WorkflowNode>,
): WorkflowNodeId[] {
  const neighborPosition = new Map<WorkflowNodeId, number>();
  neighborLayer.forEach((id, index) => neighborPosition.set(id, index));

  const decorated = currentLayer.map((id, index) => {
    const neighbors = neighborMap.get(id) as ReadonlySet<WorkflowNodeId> | undefined;
  if (!neighbors) return { id, barycenter: index, y: nodeByVisibleId.get(id)!.box.y, index };
    let sum = 0;
    let count = 0;
    for (const neighborId of neighbors) {
      const pos = neighborPosition.get(neighborId);
      if (pos !== undefined) {
        sum += pos;
        count += 1;
      }
    }
    const barycenter = count > 0 ? sum / count : index;
    const y = nodeByVisibleId.get(id)!.box.y;
    return { id, barycenter, y, index };
  });

  decorated.sort((a, b) => {
    if (Math.abs(a.barycenter - b.barycenter) > 1e-9) return a.barycenter - b.barycenter;
    if (Math.abs(a.y - b.y) > 1e-9) return a.y - b.y;
    return a.index - b.index;
  });

  return decorated.map((entry) => entry.id);
}
