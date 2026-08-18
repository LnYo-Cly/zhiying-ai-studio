import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "./workflow-types";

/** LibTV §11 media empty baseline */
export const MEDIA_EMPTY_BOX = { width: 350, height: 350 } as const;
/** Empty media + Composer open */
export const MEDIA_COMPOSER_BOX = { width: 622, height: 350 } as const;
export const AUDIO_EMPTY_BOX = { width: 350, height: 200 } as const;

const LEGACY_MEDIA_BOXES = new Set([
  "176x200", // old image
  "210x200", // old video
  "176x190", // old audio
]);

export function hasMediaPayload(node: WorkflowNode): boolean {
  const c = node.content;
  if (!c) return Boolean(node.preview.assets?.length);
  if (c.kind === "image") return Boolean(c.url || c.base64 || c.urls?.length || node.preview.assets?.length);
  if (c.kind === "video") return Boolean(c.videoUrl || node.preview.assets?.length);
  if (c.kind === "audio") return Boolean(c.audioUrl || c.base64 || node.preview.assets?.length);
  return false;
}

function parseRatio(raw: string | undefined): number | null {
  if (!raw || raw === "Auto") return null;
  const m = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(raw.trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return w / h;
}

/** Resolve target width/height for image/video/audio cards. */
export function resolveMediaNodeSize(node: WorkflowNode, composerOpen: boolean): { width: number; height: number } | null {
  if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return null;
  if (node.kind === "audio") {
    if (hasMediaPayload(node)) return { width: 350, height: 120 };
    return composerOpen ? { width: 622, height: 200 } : { ...AUDIO_EMPTY_BOX };
  }
  if (!hasMediaPayload(node)) {
    return composerOpen ? { ...MEDIA_COMPOSER_BOX } : { ...MEDIA_EMPTY_BOX };
  }
  // has content — size by generation ratio when known, else sensible defaults
  let ratio: number | null = null;
  if (node.content?.kind === "image") ratio = parseRatio(node.content.ratio);
  if (node.content?.kind === "video") ratio = parseRatio(node.content.settings?.ratio);
  if (!ratio) ratio = node.kind === "video" ? 9 / 16 : 1;
  const width = 350;
  const height = Math.max(200, Math.min(720, Math.round(width / ratio)));
  return { width, height };
}

export function withMediaBoxApplied(node: WorkflowNode, composerOpen: boolean): WorkflowNode {
  const size = resolveMediaNodeSize(node, composerOpen);
  if (!size) return node;
  if (node.box.width === size.width && node.box.height === size.height) return node;
  return { ...node, box: { ...node.box, width: size.width, height: size.height } };
}

/** Sync all media node boxes for current composer focus. */
export function syncMediaNodeBoxes(workflow: WorkflowDocument, composerNodeId: WorkflowNodeId | null): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    const next = withMediaBoxApplied(node, composerNodeId === node.id);
    if (next !== node) changed = true;
    return next;
  });
  return changed ? { ...workflow, updatedAt: new Date().toISOString(), nodes } : workflow;
}

/** One-shot migrate of legacy toy-sized media cards to 350 baseline. */
export function migrateLegacyMediaBoxes(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return node;
    const key = `${node.box.width}x${node.box.height}`;
    if (!LEGACY_MEDIA_BOXES.has(key)) return node;
    changed = true;
    return withMediaBoxApplied(node, false);
  });
  return changed ? { ...workflow, nodes } : workflow;
}
