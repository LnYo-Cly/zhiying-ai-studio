import type { JSONContent } from "@tiptap/core";
import type { Route } from "@/lib/zhiying/route-editor";
import { richTextMarkTypes, richTextNodeTypes } from "./workflow-rich-text";
import { workflowNodeTemplateMap } from "./workflow-templates";
import type { DirectorScene } from "./director/types";
import type { DirectorProjectSnapshot, DirectorSceneBinding, DirectorVideoExport, NodeContent, RichTextDocument, WorkflowEdgeKind, WorkflowNodeKind } from "./workflow-types";

export function isWorkflowNode(value: unknown) {
  return isRecord(value) && typeof value.id === "string" && isWorkflowNodeKind(value.kind) && typeof value.title === "string" &&
    isRecord(value.box) && [value.box.x, value.box.y, value.box.width, value.box.height].every((item) => typeof item === "number") &&
    Array.isArray(value.tags) && Array.isArray(value.metrics) && Array.isArray(value.actions) && isRecord(value.preview) && isRecord(value.config) &&
    (value.content === undefined || isWorkflowNodeContent(value.content)) &&
    (value.directorRoute === undefined || normalizeDirectorRoute(value.directorRoute) !== null) &&
    (value.directorProject === undefined || isDirectorProjectSnapshot(value.directorProject)) &&
    (value.directorExport === undefined || isDirectorVideoExport(value.directorExport)) &&
    (value.directorScene === undefined || isDirectorSceneBinding(value.directorScene));
}

function isWorkflowNodeContent(value: unknown): value is NodeContent {
  if (!isRecord(value) || typeof value.kind !== "string") return false;
  if (value.kind !== "text") return true;
  return typeof value.body === "string" && (value.document === undefined || isRichTextDocument(value.document));
}

function isRichTextDocument(value: unknown): value is RichTextDocument {
  if (!isRecord(value) || value.type !== "doc" || !Array.isArray(value.content)) return false;
  const budget = { nodes: 0, textLength: 0 };
  return value.content.every((child) => isRichTextNode(child, budget, 1));
}

function isRichTextNode(value: unknown, budget: { nodes: number; textLength: number }, depth: number): value is JSONContent {
  if (!isRecord(value) || typeof value.type !== "string" || !richTextNodeTypes.has(value.type)) return false;
  if (depth > 32 || ++budget.nodes > 10_000) return false;
  if (value.text !== undefined && typeof value.text !== "string") return false;
  if (typeof value.text === "string") {
    budget.textLength += value.text.length;
    if (budget.textLength > 500_000 || value.type !== "text" || value.content !== undefined) return false;
  }
  if (value.type === "text" && typeof value.text !== "string") return false;
  if (value.marks !== undefined && (!Array.isArray(value.marks) || !value.marks.every(isRichTextMark))) return false;
  if (value.attrs !== undefined && (!isRecord(value.attrs) || !Object.values(value.attrs).every(isPrimitiveRichTextAttribute))) return false;
  if (value.content !== undefined && (!Array.isArray(value.content) || !value.content.every((child) => isRichTextNode(child, budget, depth + 1)))) return false;
  return true;
}

function isRichTextMark(value: unknown) {
  return isRecord(value) && typeof value.type === "string" && richTextMarkTypes.has(value.type)
    && (value.attrs === undefined || (isRecord(value.attrs) && Object.values(value.attrs).every(isPrimitiveRichTextAttribute)));
}

function isPrimitiveRichTextAttribute(value: unknown) {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function isDirectorProjectSnapshot(value: unknown): value is DirectorProjectSnapshot {
  return isRecord(value)
    && value.format === "3d-director-desk-project"
    && typeof value.schemaVersion === "number"
    && Number.isInteger(value.schemaVersion)
    && value.schemaVersion >= 0
    && typeof value.exportedAt === "string"
    && isRecord(value.project);
}

/**
 * 原生预演台场景绑定的存储门控：跨过 localStorage/远端 JSON 边界的场景必须先过形状校验，
 * 否则一枚坏 id 会让 workbench 在 three 对象树上崩。元素校验到「id 可寻址」为止，
 * 更深的逐字段校验由 workbench 侧的领域函数按需兜底。
 */
export function isDirectorSceneBinding(value: unknown): value is DirectorSceneBinding {
  return isRecord(value)
    && typeof value.directorSceneId === "string" && value.directorSceneId.length > 0
    && typeof value.shotId === "string" && value.shotId.length > 0
    && isDirectorScene(value.scene)
    && value.scene.id === value.directorSceneId
    && value.scene.shots.some((shot) => shot.id === value.shotId);
}

function isDirectorScene(value: unknown): value is DirectorScene {
  if (!isRecord(value)) return false;
  const idKeyed = (list: unknown) => Array.isArray(list) && list.every((item) => isRecord(item) && typeof item.id === "string" && item.id.length > 0);
  return typeof value.id === "string" && value.id.length > 0
    && value.version === 1
    && typeof value.title === "string"
    && typeof value.background === "string"
    && typeof value.environmentIntensity === "number"
    && typeof value.gridVisible === "boolean"
    && idKeyed(value.objects)
    && idKeyed(value.cameras)
    && idKeyed(value.lights)
    && Array.isArray(value.shots)
    && value.shots.every((shot) => isRecord(shot) && typeof shot.id === "string" && shot.id.length > 0 && typeof shot.cameraId === "string" && typeof shot.name === "string")
    && typeof value.activeShotId === "string"
    && typeof value.createdAt === "string"
    && typeof value.updatedAt === "string";
}

function isDirectorVideoExport(value: unknown): value is DirectorVideoExport {
  if (!isRecord(value)) return false;
  const numericKeys = ["durationMs", "fps", "width", "height"] as const;
  return typeof value.exportId === "string"
    && typeof value.sourceDirectorNodeId === "string"
    && typeof value.storageUri === "string"
    && typeof value.fileName === "string"
    && typeof value.mimeType === "string"
    && typeof value.exportedAt === "string"
    && numericKeys.every((key) => typeof value[key] === "number" && Number.isFinite(value[key] as number))
    && Array.isArray(value.cameraPath);
}

/** Validates data crossing browser storage and iframe boundaries before it becomes workflow state. */
export function normalizeDirectorRoute(value: unknown): Route | null {
  if (!isRecord(value)) return null;

  const id = readNonEmptyString(value.id);
  const characterId = readNonEmptyString(value.characterId);
  if (!id || !characterId || !Array.isArray(value.points) || value.points.length < 2 || value.points.length > 200) return null;

  const points = value.points.map((point) => normalizeDirectorRoutePoint(point));
  if (points.some((point) => point === null) || new Set(points.map((point) => point!.id)).size !== points.length) return null;

  const loop = value.loop === true;
  const timestamps = normalizeDirectorRouteTimestamps(points.map((point) => point!.timestamp), loop);
  if (!timestamps) return null;

  const interpolationType = value.interpolationType === "linear" ? "linear" : value.interpolationType === "catmull-rom" ? "catmull-rom" : null;
  if (!interpolationType) return null;

  const duration = typeof value.duration === "number" && Number.isFinite(value.duration) && value.duration >= 0.1 && value.duration <= 120
    ? value.duration
    : null;
  if (duration === null) return null;

  return {
    id,
    characterId,
    interpolationType,
    loop,
    duration,
    snapToGround: value.snapToGround !== false,
    points: points.map((point, index) => ({ ...point!, timestamp: timestamps[index] })),
  };
}

function normalizeDirectorRoutePoint(value: unknown): Route["points"][number] | null {
  if (!isRecord(value) || !Array.isArray(value.position) || value.position.length !== 3) return null;
  const id = readNonEmptyString(value.id);
  if (!id || !value.position.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate))) return null;

  const poseId = readNonEmptyString(value.poseId);
  return {
    id,
    position: value.position as [number, number, number],
    timestamp: typeof value.timestamp === "number" && Number.isFinite(value.timestamp) ? value.timestamp : undefined,
    ...(poseId ? { poseId } : {}),
  };
}

function normalizeDirectorRouteTimestamps(values: Array<number | undefined>, loop: boolean): number[] | null {
  const normalized = values.map((value, index) => value ?? index / (loop ? values.length : Math.max(values.length - 1, 1)));
  if (loop && normalized[0] === 0 && normalized[normalized.length - 1] === 1) {
    const legacyScale = (normalized.length - 1) / normalized.length;
    normalized.forEach((value, index) => {
      normalized[index] = value * legacyScale;
    });
  }
  if (normalized.some((value, index) =>
    value < 0 || value > 1 || (index === 0 ? value !== 0 : value <= normalized[index - 1]) || (loop && index === normalized.length - 1 && value >= 1)
  )) {
    return null;
  }
  if (!loop && normalized[normalized.length - 1] !== 1) return null;
  return normalized;
}

function readNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isWorkflowEdge(value: unknown) {
  return isRecord(value) && typeof value.id === "string" && isWorkflowEdgeKind(value.kind) && isPortRef(value.source) && isPortRef(value.target) && typeof value.label === "string" && typeof value.note === "string";
}

function isWorkflowNodeKind(value: unknown): value is WorkflowNodeKind {
  // 单一数据源：start/end 是画布锚点，其余种类以节点模板表为准，新增模板自动覆盖，避免白名单漂移。
  if (typeof value !== "string") return false;
  return value === "start" || value === "end" || workflowNodeTemplateMap.has(value as Exclude<WorkflowNodeKind, "start" | "end">);
}

function isWorkflowEdgeKind(value: unknown): value is WorkflowEdgeKind {
  return typeof value === "string" && ["reference", "continuity", "compose", "result"].includes(value);
}

function isPortRef(value: unknown) {
  return isRecord(value) && typeof value.nodeId === "string" && (value.side === "input" || value.side === "output");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
