/**
 * 3D-BOX 导演台 agent 场景写操作词汇（host 侧）+ 结构化输出解析。
 *
 * 线协议与 .director-desk-src/src/editor/io/ops-executor.ts 的 DirectorSceneOp 对齐；
 * iframe 内 executor 是全量校验 + 事务落地的唯一权威，这里只做「能把请求送上线的
 * shape 校验 + agent 输出解析」。
 *
 * 降级说明：studio-agent v1 契约只有 workspace_propose_ops，其 op 词表面向 workflow
 * 画布节点（add-node/update-node/delete-node/connect-nodes/select-nodes），没有面向
 * 3D 场景的工具通道；因此本链路走「prompt 约束的结构化 JSON 文本输出」——模型严格
 * 输出 {"ops": DirectorSceneOp[]}，宿主解析 + shape 校验后经 ops.apply 送入 iframe，
 * 解析失败直接回执错误，不触碰场景。
 */

export const DIRECTOR_AGENT_OPS_MAX_COUNT = 64;

export const DIRECTOR_AGENT_OP_TYPES = [
  "addObject",
  "updateObject",
  "removeObject",
  "addCamera",
  "updateCamera",
  "removeCamera",
  "setActiveCamera",
  "selectObject",
] as const;

export type DirectorVec3 = [number, number, number];

export type DirectorTransformPatch = {
  position?: DirectorVec3;
  rotation?: DirectorVec3;
  scale?: DirectorVec3;
};

export type DirectorSceneObjectSpec =
  | { kind: "character"; name?: string; color?: string; bodyType?: string; transform?: DirectorTransformPatch }
  | { kind: "prop"; geometryType: string; name?: string; color?: string; transform?: DirectorTransformPatch }
  | { kind: "model"; assetId: string; name?: string; color?: string; transform?: DirectorTransformPatch };

export type DirectorCameraSpec = {
  name?: string;
  fov?: number;
  position?: DirectorVec3;
  target?: DirectorVec3;
};

export type DirectorCameraPatch = {
  name?: string;
  fov?: number;
  transform?: DirectorTransformPatch;
  target?: DirectorVec3;
  targetMode?: "manual" | "object";
  targetObjectId?: string | null;
};

export type DirectorObjectPatch = {
  name?: string;
  color?: string;
  visible?: boolean;
  locked?: boolean;
  transform?: DirectorTransformPatch;
};

export type DirectorSceneOp =
  | { type: "addObject"; object: DirectorSceneObjectSpec }
  | { type: "updateObject"; id: string; patch: DirectorObjectPatch }
  | { type: "removeObject"; id: string }
  | { type: "addCamera"; camera?: DirectorCameraSpec }
  | { type: "updateCamera"; id: string; patch: DirectorCameraPatch }
  | { type: "removeCamera"; id: string }
  | { type: "setActiveCamera"; id: string }
  | { type: "selectObject"; id: string | null };

export type DirectorAgentOpIssue = { index: number; message: string };

/** ops.apply 回执（extension response data / error.issues 镜像）。 */
export type DirectorOpsApplyReceipt = {
  ok: boolean;
  applied: number;
  errors: DirectorAgentOpIssue[];
  message?: string;
};

const OP_TYPE_SET = new Set<string>(DIRECTOR_AGENT_OP_TYPES);
const OBJECT_KINDS = new Set(["character", "prop", "model"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** shape 级必填字段检查（存在性/类型由 iframe executor 终判）。 */
function checkOpRequiredFields(op: Record<string, unknown>, index: number): string | null {
  const needId = () => (isNonEmptyString(op.id) ? null : `ops[${index}].id 缺失`);
  switch (op.type) {
    case "addObject": {
      if (!isRecord(op.object)) return `ops[${index}].object 缺失`;
      if (!OBJECT_KINDS.has(String(op.object.kind))) return `ops[${index}].object.kind 无效`;
      if (op.object.kind === "prop" && !isNonEmptyString(op.object.geometryType)) {
        return `ops[${index}].object.geometryType 缺失`;
      }
      if (op.object.kind === "model" && !isNonEmptyString(op.object.assetId)) {
        return `ops[${index}].object.assetId 缺失`;
      }
      return null;
    }
    case "updateObject":
    case "updateCamera":
      return needId() ?? (isRecord(op.patch) ? null : `ops[${index}].patch 缺失`);
    case "removeObject":
    case "removeCamera":
    case "setActiveCamera":
      return needId();
    case "addCamera":
      return op.camera === undefined || isRecord(op.camera) ? null : `ops[${index}].camera 无效`;
    case "selectObject":
      return op.id === null || isNonEmptyString(op.id) ? null : `ops[${index}].id 无效`;
    default:
      return `ops[${index}] 类型无效`;
  }
}

function extractJsonCandidate(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = (fenced?.[1] ?? trimmed).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  return candidate.slice(start, end + 1);
}

export type DirectorOpsParseResult =
  | { ok: true; ops: DirectorSceneOp[] }
  | { ok: false; error: string };

/**
 * 解析 agent 的文本输出为 {"ops": DirectorSceneOp[]}。
 * 容错只到「剥 code fence + 截取最外层 JSON 对象」，不猜语义；
 * shape 之外的校验交给 iframe ops-executor。
 */
export function parseDirectorOpsText(text: string): DirectorOpsParseResult {
  const candidate = extractJsonCandidate(text);
  if (!candidate) return { ok: false, error: "agent 输出中找不到 JSON 对象" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return { ok: false, error: "agent 输出不是合法 JSON" };
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.ops)) {
    return { ok: false, error: 'agent 输出缺少 "ops" 操作数组' };
  }
  const ops = parsed.ops;
  if (ops.length > DIRECTOR_AGENT_OPS_MAX_COUNT) {
    return { ok: false, error: `ops 一次最多 ${DIRECTOR_AGENT_OPS_MAX_COUNT} 个` };
  }
  for (const [index, raw] of ops.entries()) {
    if (!isRecord(raw) || typeof raw.type !== "string" || !OP_TYPE_SET.has(raw.type)) {
      return { ok: false, error: `ops[${index}] 不是合法操作` };
    }
    const error = checkOpRequiredFields(raw, index);
    if (error) return { ok: false, error };
  }
  return { ok: true, ops: ops as DirectorSceneOp[] };
}

/**
 * project.get 响应 → 注入 prompt 的精简场景上下文。
 * 只保留 agent 引用 id / 定位所需的字段，避免整份工程 JSON 进 prompt。
 */
export function buildDirectorSceneContext(snapshot: unknown): Record<string, unknown> {
  const envelope = isRecord(snapshot) ? snapshot : {};
  const project = isRecord(envelope.project) ? envelope.project : envelope;

  const objects = (Array.isArray(project.objects) ? project.objects : [])
    .filter(isRecord)
    .map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      visible: item.visible,
      locked: item.locked,
      transform: isRecord(item.transform) ? item.transform : undefined,
    }));

  const cameras = (Array.isArray(project.cameras) ? project.cameras : [])
    .filter(isRecord)
    .map((item) => ({
      id: item.id,
      name: item.name,
      fov: item.fov,
      transform: isRecord(item.transform) ? item.transform : undefined,
      target: item.target,
      targetObjectId: item.targetObjectId,
    }));

  const modelAssets = (Array.isArray(project.assets) ? project.assets : [])
    .filter((item) => isRecord(item) && item.sourceType === "model" && item.kind !== "panorama")
    .map((item) => ({ id: item.id, name: item.name, fileName: item.fileName }));

  return {
    activeCameraId: typeof project.activeCameraId === "string" ? project.activeCameraId : null,
    objects,
    cameras,
    modelAssets,
  };
}

/**
 * agent 调用提示词：输出契约 + op 词表 + 当前场景 + 选区上下文 + 用户指令。
 * 场景 JSON 直接放进 text——parse 契约要求模型必须看到对象/镜头 id，
 * 不依赖未文档化的 workspaceSnapshot 注入行为。
 */
export function buildDirectorAgentPrompt(args: {
  text: string;
  selectionContext?: Record<string, unknown>;
  scene: Record<string, unknown>;
}): string {
  const selection = args.selectionContext && Object.keys(args.selectionContext).length > 0
    ? JSON.stringify(args.selectionContext)
    : "（无）";

  return [
    "你是 3D-BOX 导演台的场景操作 agent。根据用户指令，输出对当前 3D 场景的事务化写操作批次。",
    "",
    "## 输出契约（必须严格遵守）",
    "- 只输出一个 JSON 对象，不要任何解释、Markdown 标题或多余文本。",
    '- 结构固定为 {"ops": [ ... ]}；ops 按数组顺序执行，任一失败整批不落（事务）。',
    `- 一次最多 ${DIRECTOR_AGENT_OPS_MAX_COUNT} 个操作；不需要改场景时输出 {"ops": []}。`,
    "- 只允许引用「当前场景」中存在的对象 id / 镜头 id / 模型资产 id。",
    "",
    "## 操作词汇",
    '- {"type":"addObject","object":{"kind":"character","name?","color?","bodyType?","transform?"}}',
    '  或 {"kind":"prop","geometryType":"box|sphere|cylinder|torus|cone|pyramid","name?","color?","transform?"}',
    '  或 {"kind":"model","assetId":"<modelAssets 中的 id>","name?","transform?"}',
    '- {"type":"updateObject","id":"...","patch":{"name?","color?","visible?","locked?","transform?"}}',
    '- {"type":"removeObject","id":"..."}（对象或镜头 id 均可；删镜头会连带其场景辅助对象）',
    '- {"type":"addCamera","camera":{"name?","fov?","position?","target?"}}（等价于新建镜头/shot）',
    '- {"type":"updateCamera","id":"...","patch":{"name?","fov?","transform?","target?","targetMode?","targetObjectId?"}}',
    '- {"type":"removeCamera","id":"..."}',
    '- {"type":"setActiveCamera","id":"..."}',
    '- {"type":"selectObject","id":"... 或 null"}',
    "",
    "## 字段约定",
    "- transform: {\"position\":[x,y,z],\"rotation\":[x,y,z],\"scale\":[x,y,z]}，全部可选；向量一律 3 元数值数组。",
    "- bodyType 可选：mannequin/female/broad/muscular/slim/teen/child/chibi。",
    "- fov 取 10-120；targetMode 取 manual/object。",
    "",
    "## 当前场景",
    JSON.stringify(args.scene),
    "",
    "## 选中上下文",
    selection,
    "",
    "## 用户指令",
    args.text.trim(),
  ].join("\n");
}

/** ops.apply extension response → 统一回执（iframe agent-result payload 的数据源）。 */
export function readDirectorOpsReceipt(payload: unknown): DirectorOpsApplyReceipt | null {
  if (!isRecord(payload) || payload.action !== "ops.apply") return null;
  if (payload.ok === true && isRecord(payload.data)) {
    const applied = typeof payload.data.applied === "number" && Number.isFinite(payload.data.applied)
      ? Math.max(0, Math.trunc(payload.data.applied))
      : 0;
    return { ok: true, applied, errors: [] };
  }
  if (payload.ok === false && isRecord(payload.error)) {
    const issues = Array.isArray(payload.error.issues)
      ? payload.error.issues
          .filter((item): item is { index: number; message: string } => (
            isRecord(item)
            && typeof item.index === "number"
            && typeof item.message === "string"
          ))
          .map((item) => ({ index: Math.trunc(item.index), message: item.message }))
      : [];
    return {
      ok: false,
      applied: 0,
      errors: issues,
      message: typeof payload.error.message === "string" ? payload.error.message : "场景操作被拒绝",
    };
  }
  return { ok: false, applied: 0, errors: [], message: "ops.apply 回执无效" };
}
