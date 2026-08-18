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
// Smallest graph-aware spacing constants — shared by the helper and its test.
const ORGANIZE_COLUMN_GAP = 96;
const ORGANIZE_ROW_GAP = 48;

export interface OrganizeWorkflowCanvasLayoutOptions {
  columnGap?: number;
  rowGap?: number;
  originX?: number;
  originY?: number;
}

/**
 * Deterministic layered graph layout for the visible workflow nodes.
 *
 * The layout follows the Sugiyama-framework recipe adapted for the canvas:
 *
 * 1. **Partition** — visible nodes that participate in at least one visible
 *    edge form the *connected* subgraph; nodes with no visible edges are
 *    *isolated* and are laid out separately so they never collapse into the
 *    same single column as layer-0 sources.
 * 2. **Layering** — connected nodes are assigned to layers via longest-path
 *    topological sort (Kahn's). Upstream is always left of downstream. Cycles
 *    get a safe fallback layer.
 * 3. **Ordering** — within each layer, nodes are re-ordered by the barycenter
 *    heuristic (average position of neighbours in the adjacent layer) across
 *    alternating down/up sweeps. Ties are broken by the node's original
 *    spatial Y then X, yielding a stable, crossing-reducing order.
 * 4. **Placement** — layers are placed left-to-right; nodes in each layer are
 *    stacked top-to-bottom, centered around the vertical midpoint of the
 *    tallest layer. Isolated nodes form a spatially-sorted grid below the
 *    connected subgraph (or at the origin when there is no connected subgraph).
 *
 * The function is pure and deterministic: the same input always yields the
 * same output. It only rewrites `box.x`/`box.y` for visible nodes — sizes,
 * content, config, ids, edges, schema, the `start`/`end` hidden anchors, and
 * infinite-canvas world coordinates are all preserved. A no-visible-node input
 * returns the same reference untouched (no dirty fingerprint churn).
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

  // Partition: nodes with ≥1 visible edge go through the layered graph layout;
  // edge-less nodes are placed in a spatially-sorted grid so they don't form a
  // single ultra-tall column alongside layer-0 sources.
  const connectedIds = new Set<WorkflowNodeId>();
  for (const node of visibleNodes) {
    if (incoming.get(node.id)!.size > 0 || outgoing.get(node.id)!.size > 0) {
      connectedIds.add(node.id);
    }
  }

  const nextBoxes = new Map<WorkflowNodeId, WorkflowBox>();
  let connectedHeight = 0;

  // ---- Connected subgraph: longest-path layering + barycenter ordering ----
  if (connectedIds.size > 0) {
    const layer = new Map<WorkflowNodeId, number>();
    const remainingInDegree = new Map<WorkflowNodeId, number>();
    for (const id of connectedIds) {
      const degree = incoming.get(id)!.size;
      remainingInDegree.set(id, degree);
      if (degree === 0) layer.set(id, 0);
    }
    // Deterministic Kahn seed: workflow.nodes insertion order.
    const queue: WorkflowNodeId[] = workflow.nodes
      .filter((node) => connectedIds.has(node.id) && incoming.get(node.id)!.size === 0)
      .map((node) => node.id);
    const processed = new Set<WorkflowNodeId>();
    while (queue.length > 0) {
      const id = queue.shift()!;
      processed.add(id);
      const currentLayer = layer.get(id) ?? 0;
      for (const targetId of outgoing.get(id)!) {
        if (!connectedIds.has(targetId)) continue;
        layer.set(targetId, Math.max(layer.get(targetId) ?? 0, currentLayer + 1));
        const next = (remainingInDegree.get(targetId) ?? 1) - 1;
        remainingInDegree.set(targetId, next);
        if (next === 0) queue.push(targetId);
      }
    }
    // Cycle fallback: place one layer past the highest-layered predecessor.
    for (const id of connectedIds) {
      if (processed.has(id)) continue;
      let best = -1;
      for (const sourceId of incoming.get(id)!) {
        const value = layer.get(sourceId);
        if (value !== undefined && value > best) best = value;
      }
      layer.set(id, best + 1);
    }

    const maxLayer = [...connectedIds].reduce((max, id) => Math.max(max, layer.get(id) ?? 0), 0);
    const layers: WorkflowNodeId[][] = Array.from({ length: maxLayer + 1 }, () => []);
    // Seed each layer by original spatial position (Y, then X) for a stable,
    // visually meaningful starting order before barycenter refinement.
    const seedOrder = [...connectedIds].sort((a, b) => {
      const boxA = nodeByVisibleId.get(a)!.box;
      const boxB = nodeByVisibleId.get(b)!.box;
      const dy = boxA.y - boxB.y;
      return Math.abs(dy) > 1e-9 ? dy : boxA.x - boxB.x;
    });
    for (const id of seedOrder) {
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
      ids.reduce((sum, id) => sum + (nodeByVisibleId.get(id)?.box.height ?? 0), 0)
      + Math.max(0, ids.length - 1) * rowGap,
    );
    connectedHeight = layerHeights.length > 0 ? Math.max(...layerHeights) : 0;
    const centerY = originY + connectedHeight / 2;

    let cursorX = originX;
    for (let index = 0; index < layers.length; index += 1) {
      const ids = layers[index];
      const layerWidth = ids.reduce((max, id) => Math.max(max, nodeByVisibleId.get(id)?.box.width ?? 0), 0);
      const layerHeight = layerHeights[index];
      let cursorY = centerY - layerHeight / 2;
      for (const id of ids) {
        const node = nodeByVisibleId.get(id);
        if (!node) continue;
        nextBoxes.set(id, { ...node.box, x: cursorX, y: cursorY });
        cursorY += node.box.height + rowGap;
      }
      cursorX += layerWidth + columnGap;
    }
  }

  // ---- Isolated nodes: spatially-sorted grid below the connected subgraph ----
  const isolatedNodes = visibleNodes.filter((node) => !connectedIds.has(node.id));
  if (isolatedNodes.length > 0) {
    // Preserve relative spatial order: sort by original Y, then X.
    const sortedIsolated = [...isolatedNodes].sort((a, b) => {
      const dy = a.box.y - b.box.y;
      if (Math.abs(dy) > 1e-9) return dy;
      return a.box.x - b.box.x;
    });

    const columns = Math.max(1, Math.ceil(Math.sqrt(sortedIsolated.length)));
    const gridOriginY = connectedIds.size > 0 ? originY + connectedHeight + rowGap * 2 : originY;

    // Pre-compute per-column widths and per-row heights so variable-size nodes
    // never overlap in the grid.
    const rowCount = Math.ceil(sortedIsolated.length / columns);
    const columnWidths = new Array(columns).fill(0);
    const rowHeights = new Array(rowCount).fill(0);
    sortedIsolated.forEach((node, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      columnWidths[col] = Math.max(columnWidths[col], node.box.width);
      rowHeights[row] = Math.max(rowHeights[row], node.box.height);
    });

    const columnX = [originX];
    for (let c = 0; c < columns - 1; c += 1) {
      columnX.push(columnX[c] + columnWidths[c] + columnGap);
    }
    const rowY = [gridOriginY];
    for (let r = 0; r < rowCount - 1; r += 1) {
      rowY.push(rowY[r] + rowHeights[r] + rowGap);
    }

    sortedIsolated.forEach((node, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      nextBoxes.set(node.id, { ...node.box, x: columnX[col], y: rowY[row] });
    });
  }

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

/**
 * Re-orders a single layer by the barycenter (average index) of its nodes'
 * neighbours in an adjacent layer. Nodes whose neighbours are all outside the
 * reference layer keep their current position; ties are broken by original
 * spatial Y then original index, guaranteeing deterministic output.
 */
function orderByNeighborBarycenter(
  currentLayer: WorkflowNodeId[],
  neighborLayer: WorkflowNodeId[],
  neighborMap: Map<WorkflowNodeId, Set<WorkflowNodeId>>,
  nodeByVisibleId: Map<WorkflowNodeId, WorkflowNode>,
): WorkflowNodeId[] {
  const neighborPosition = new Map<WorkflowNodeId, number>();
  neighborLayer.forEach((id, index) => neighborPosition.set(id, index));

  const decorated = currentLayer.map((id, index) => {
    const neighbors = neighborMap.get(id)!;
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
