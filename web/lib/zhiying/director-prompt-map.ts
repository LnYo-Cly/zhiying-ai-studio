import type { DirectorProjectSnapshot } from "./workflow-types";

/**
 * Maps a 3D-BOX director project snapshot into a model-neutral prompt prefix.
 * Subjects are flattened into 主体N tokens with kind-aware labels and spatial
 * relations relative to the active camera; shot order and camera context are
 * appended so image/video nodes receiving previz exports keep the 3D layout.
 */

const MAX_SUBJECTS = 8;
const MAX_PREFIX_LENGTH = 600;

const KIND_LABELS: Record<string, string> = {
  character: "人物",
  scene: "场景元素",
  prop: "道具",
};

const GEOMETRY_LABELS: Record<string, string> = {
  box: "立方体",
  sphere: "球体",
  cylinder: "圆柱体",
  torus: "环状体",
  cone: "圆锥",
  pyramid: "棱锥",
};

interface SnapshotObject {
  id: string;
  name: string;
  kind: string;
  visible: boolean;
  geometryType?: string;
  position: [number, number, number];
}

interface SnapshotCamera {
  id: string;
  name: string;
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
  durationSeconds: number;
  motionKeyframes: number;
}

export interface DirectorPromptSubject {
  token: string;
  name: string;
  kindLabel: string;
  relation: string | null;
}

export interface DirectorPromptContext {
  subjects: DirectorPromptSubject[];
  cameraName: string | null;
  cameraFov: number | null;
  shotLine: string | null;
  prefix: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function tuple3(value: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return fallback;
  const numbers = value.map((item) => (typeof item === "number" && Number.isFinite(item) ? item : 0));
  return [numbers[0], numbers[1], numbers[2]];
}

function readObjects(project: Record<string, unknown>): SnapshotObject[] {
  if (!Array.isArray(project.objects)) return [];
  return project.objects.flatMap((item): SnapshotObject[] => {
    if (!isRecord(item) || typeof item.id !== "string") return [];
    const kind = typeof item.kind === "string" ? item.kind : "prop";
    if (kind === "camera" || kind === "panorama") return [];
    if (item.visible === false) return [];
    const transform = isRecord(item.transform) ? item.transform : {};
    return [{
      id: item.id,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : "未命名",
      kind,
      visible: item.visible !== false,
      geometryType: typeof item.geometryType === "string" ? item.geometryType : undefined,
      position: tuple3(transform.position, [0, 0, 0]),
    }];
  });
}

function readCameras(project: Record<string, unknown>): SnapshotCamera[] {
  if (!Array.isArray(project.cameras)) return [];
  return project.cameras.flatMap((item): SnapshotCamera[] => {
    if (!isRecord(item) || typeof item.id !== "string") return [];
    const transform = isRecord(item.transform) ? item.transform : {};
    const motionPath = isRecord(item.motionPath) ? item.motionPath : {};
    const duration = typeof motionPath.duration === "number" && Number.isFinite(motionPath.duration)
      ? motionPath.duration
      : 6;
    return [{
      id: item.id,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : "未命名机位",
      fov: typeof item.fov === "number" && Number.isFinite(item.fov) ? item.fov : 50,
      position: tuple3(transform.position, [0, 2, 8]),
      target: tuple3(item.target, [0, 1, 0]),
      durationSeconds: duration,
      motionKeyframes: Array.isArray(motionPath.keyframes) ? motionPath.keyframes.length : 0,
    }];
  });
}

function subjectKindLabel(subject: SnapshotObject) {
  if (subject.kind === "prop" && subject.geometryType && GEOMETRY_LABELS[subject.geometryType]) {
    return `基础几何体·${GEOMETRY_LABELS[subject.geometryType]}`;
  }
  return KIND_LABELS[subject.kind] ?? "道具";
}

/** Horizontal relation of a subject to the active camera (前方/后方/偏左/偏右 + distance). */
function describeRelation(subject: SnapshotObject, camera: SnapshotCamera | null): string | null {
  if (!camera) return null;
  const forward = [camera.target[0] - camera.position[0], camera.target[2] - camera.position[2]];
  const offset = [subject.position[0] - camera.position[0], subject.position[2] - camera.position[2]];
  const forwardLength = Math.hypot(forward[0], forward[1]);
  const offsetLength = Math.hypot(offset[0], offset[1]);
  if (offsetLength < 0.05) return "镜头所在处";

  const distance3d = Math.hypot(
    subject.position[0] - camera.position[0],
    subject.position[1] - camera.position[1],
    subject.position[2] - camera.position[2]
  );
  const distanceText = `${distance3d.toFixed(1)}m`;
  if (forwardLength < 0.0001) return `距镜头 ${distanceText}`;

  const dot = (offset[0] * forward[0] + offset[1] * forward[1]) / (offsetLength * forwardLength);
  // Screen-right = forward × worldUp = (-fz, 0, fx); dot(offset, right) = fx*oz - fz*ox.
  const crossY = forward[0] * offset[1] - forward[1] * offset[0];
  const side = crossY >= 0 ? "右" : "左";
  let heading: string;
  if (dot > 0.86) heading = "镜头正前方";
  else if (dot < -0.86) heading = "镜头后方";
  else heading = dot >= 0 ? `镜头前方偏${side}` : `镜头后方偏${side}`;

  const height = subject.position[1] - camera.position[1];
  const heightText = height > 1.5 ? "（高处）" : height < -1.5 ? "（低处）" : "";
  return `${heading} ${distanceText}${heightText}`;
}

function buildShotLine(cameras: SnapshotCamera[], activeCameraId: string | null) {
  if (!cameras.length) return null;
  const segments = cameras.map((camera, index) => {
    const markers = [
      `镜${index + 1} ${camera.name} ${camera.durationSeconds.toFixed(1)}s`,
    ];
    if (camera.motionKeyframes >= 2) markers.push(`${camera.motionKeyframes}个运镜点`);
    if (camera.id === activeCameraId) markers.push("当前机位");
    return markers.join("，");
  });
  return segments.join(" → ");
}

/**
 * Builds the structured prompt context. Returns null when the snapshot has no
 * usable project payload — callers then leave the node prompt untouched.
 */
export function buildDirectorPromptContext(
  snapshot: DirectorProjectSnapshot | null | undefined
): DirectorPromptContext | null {
  if (!snapshot || !isRecord(snapshot.project)) return null;
  const objects = readObjects(snapshot.project);
  const cameras = readCameras(snapshot.project);
  if (!objects.length && !cameras.length) return null;

  const activeCameraId = typeof snapshot.project.activeCameraId === "string"
    ? snapshot.project.activeCameraId
    : null;
  const activeCamera = cameras.find((camera) => camera.id === activeCameraId) ?? cameras[0] ?? null;

  const subjects: DirectorPromptSubject[] = objects.slice(0, MAX_SUBJECTS).map((object, index) => ({
    token: `主体${index + 1}`,
    name: object.name,
    kindLabel: subjectKindLabel(object),
    relation: describeRelation(object, activeCamera),
  }));

  const subjectText = subjects
    .map((subject) => `${subject.token}=${subject.name}（${subject.kindLabel}${subject.relation ? `，${subject.relation}` : ""}）`)
    .join("；");
  const cameraText = activeCamera
    ? `机位：${activeCamera.name}（FOV ${Math.round(activeCamera.fov)}°）`
    : null;
  const shotLine = buildShotLine(cameras, activeCamera?.id ?? null);

  const parts = [
    "【3D-BOX预演】",
    subjectText ? `${subjectText}。` : "",
    cameraText ? `${cameraText}。` : "",
    shotLine ? `分镜：${shotLine}。` : "",
  ];
  const prefix = parts.join("").slice(0, MAX_PREFIX_LENGTH);

  return {
    subjects,
    cameraName: activeCamera?.name ?? null,
    cameraFov: activeCamera?.fov ?? null,
    shotLine,
    prefix,
  };
}

/** One-line prompt prefix, or null when the snapshot carries no previz data. */
export function buildDirectorPromptPrefix(snapshot: DirectorProjectSnapshot | null | undefined) {
  return buildDirectorPromptContext(snapshot)?.prefix ?? null;
}

/**
 * Prepends the previz prefix to an existing node prompt. When the snapshot is
 * absent/empty the original prompt is returned unchanged.
 */
export function withDirectorPromptPrefix(
  prompt: string | undefined,
  snapshot: DirectorProjectSnapshot | null | undefined
): string | undefined {
  const prefix = buildDirectorPromptPrefix(snapshot);
  if (!prefix) return prompt;
  const trimmed = prompt?.trim();
  return trimmed ? `${prefix}\n${trimmed}` : prefix;
}
