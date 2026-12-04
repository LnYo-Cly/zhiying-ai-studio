import type { JSONContent } from "@tiptap/core";
import type { Route } from "@/lib/zhiying/route-editor";
import type { DirectorScene } from "./director/types";

export const WORKFLOW_SCHEMA_VERSION = 1 as const;
export const WORKFLOW_STORAGE_KEY = "zhiying:m1:workflow:v1";

export type WorkflowNodeId = `node_${string}`;
export type WorkflowEdgeId = `edge_${string}`;

/**
 * 节点 kind 的唯一白名单（可新建/可连线/Agent 可提）。已退役的 start/end 锚点、
 * comfyui 等旧节点不在其中；shot/frame-analysis 亦按 dec_06BF21DB6CA48D58A56DE7D3B0
 * 摘出——见 RETIRED_NODE_KINDS。未知 kind 永不进入可见集。
 */
export const WORKFLOW_NODE_KINDS = [
  "character", "scene", "director", "image", "video",
  "script", "text", "audio", "smart-clip",
  // 扩展节点 kind（canvas-shared-foundation）：展示/容器/处理/配置型节点。
  // 能力行、模板、nodeKindMeta、渲染分发、Agent 词汇表必须同步——缺一处即为不可渲染死类型。
  "art-critique", "batch-table", "chart", "colorgrade", "compare",
  "config", "drawing", "frame", "html", "markdown",
  "media-conversion", "panorama", "skill", "svg",
] as const;

export type WorkflowNodeKind = (typeof WORKFLOW_NODE_KINDS)[number];

/**
 * 已退役 kind（停用兜底语义）：旧文档中的节点仍可反序列化，渲染为「已停用」卡
 * ——可见、可选中、可删除，不可编辑、不可连线、不可新建、Agent 词汇表不承认。
 * isWorkflowNodeKind 保持严格白名单；需要放行旧文档处显式叠加 isRetiredNodeKind。
 */
export const RETIRED_NODE_KINDS = ["shot", "frame-analysis"] as const;
export type RetiredNodeKind = (typeof RETIRED_NODE_KINDS)[number];

/** 节点文档上可能出现的全部 kind（白名单 ∪ 退役）。 */
export type AnyWorkflowNodeKind = WorkflowNodeKind | RetiredNodeKind;

export function isWorkflowNodeKind(value: unknown): value is WorkflowNodeKind {
  return typeof value === "string" && (WORKFLOW_NODE_KINDS as readonly string[]).includes(value);
}

export function isRetiredNodeKind(value: unknown): value is RetiredNodeKind {
  return typeof value === "string" && (RETIRED_NODE_KINDS as readonly string[]).includes(value);
}
export type WorkflowEdgeKind = "reference" | "continuity" | "compose" | "result";
export type WorkflowPortSide = "input" | "output";
export type WorkflowNodeStatus = "default" | "active" | "success" | "generating" | "error";

export type WorkflowImageAssetStatus = "loading" | "error" | "success";

export interface WorkflowImageAsset {
  url: string;
  status?: WorkflowImageAssetStatus;
  errorDetails?: string;
}

export type WorkflowImageAssetValue = string | WorkflowImageAsset;

/** Normalize persisted image URLs while keeping legacy string[] documents readable. */
export function getImageContentAssets(values?: readonly WorkflowImageAssetValue[]): WorkflowImageAsset[] {
  return (values ?? []).map((value) => typeof value === "string" ? { url: value } : value);
}

export function getImageContentUrls(values?: readonly WorkflowImageAssetValue[]): string[] {
  return getImageContentAssets(values).map((asset) => asset.url).filter(Boolean);
}

export function getImageContentStatus(assets: readonly WorkflowImageAsset[]): WorkflowImageAssetStatus {
  if (assets.some((asset) => asset.status === "loading")) return "loading";
  if (assets.length > 0 && assets.every((asset) => asset.status === "error")) return "error";
  return "success";
}

export interface WorkflowPoint {
  x: number;
  y: number;
}

export interface WorkflowBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkflowPortRef {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
}

export interface WorkflowMetric {
  label: string;
  value: string;
}

export interface WorkflowAction {
  id: string;
  label: string;
  hint: string;
  kind: "primary" | "secondary" | "ghost";
}

export interface WorkflowPreview {
  kind: "image-grid" | "image" | "text" | "video" | "stack";
  assets?: string[];
  text?: string;
  caption?: string;
  scores?: WorkflowMetric[];
}

export interface DirectorReferenceVideoMeta {
  fileName: string;
  mimeType: string;
  durationMs: number;
  fps: number;
  width: number;
  height: number;
  cameraPath: Array<{ fov: number; position: number[]; target: number[] }>;
  availableInSession: boolean;
  /** Blob URL for video preview (valid only during session) */
  videoUrl?: string;
}

/**
 * 原生 3D 预演台场景绑定：场景整体内嵌在节点上（workspace JSON 是唯一持久层，
 * 没有独立 scene 表）。directorSceneId 与 scene.id 恒等，显式落 schema 便于检索；
 * shotId 是卡片缩略图与 overlay 重开时聚焦的镜头，默认跟随 scene.activeShotId。
 */
export interface DirectorSceneBinding {
  directorSceneId: string;
  shotId: string;
  scene: DirectorScene;
}

/** An immutable video artifact produced by one director export. */
export interface DirectorVideoExport {
  exportId: string;
  sourceDirectorNodeId: WorkflowNodeId;
  storageUri: string;
  fileName: string;
  mimeType: string;
  durationMs: number;
  fps: number;
  width: number;
  height: number;
  cameraPath: Array<{ fov: number; position: number[]; target: number[] }>;
  exportedAt: string;
}

export interface WorkflowNode {
  id: WorkflowNodeId;
  /** 白名单 ∪ 退役 kind（旧文档兼容）；创建路径只允许 WorkflowNodeKind。 */
  kind: AnyWorkflowNodeKind;
  title: string;
  subtitle: string;
  summary: string;
  detail: string;
  tags: string[];
  metrics: WorkflowMetric[];
  actions: WorkflowAction[];
  preview: WorkflowPreview;
  box: WorkflowBox;
  status: WorkflowNodeStatus;
  /** 上游生成失败或会话中断时展示给创作者的可重试原因。 */
  errorDetails?: string;
  visible?: boolean;
  /** 协作 P2：锁定节点不可拖动/编辑/删除（任何 editor 可解——防误拖，非权限系统）。 */
  locked?: boolean;
  config: Record<string, string | number | boolean | string[]>;
  /** Type-specific content set by the node work panel (generation result, edited data, etc.). */
  content?: NodeContent;
  directorReferenceVideo?: DirectorReferenceVideoMeta;
  /** route-editor 手绘运镜路线（route-panel / collab prop-patch 读写）。 */
  directorRoute?: Route;
  /** Present only on immutable video result nodes emitted by a director export. */
  directorExport?: DirectorVideoExport;
  /** 原生 R3F 预演台的场景绑定（workspace JSON 唯一持久层）。 */
  directorScene?: DirectorSceneBinding;
}

// ---- Node content types (set by work panels) ----

export interface ScriptShot {
  number: number;
  shotType: string;
  cameraMove: string;
  visual: string;
  dialogue: string;
  duration: number;
}

// ---- 剧本/分镜分层 schema（AI 短剧创作，2026-08-24 方案）----
// Project → ScriptNode(screenplay + scenes) → SceneSection(shots) → Generation(画布媒体节点, result 边 1:N)

/** 景别（行业 shot list 枚举） */
export type ShotSize = "ECU" | "CU" | "MCU" | "MS" | "WS" | "EWS";
/** 机位角度 */
export type CameraAngle = "eye" | "low" | "high" | "dutch" | "overhead";
/** 运镜 */
export type CameraMove = "static" | "pan" | "tilt" | "dolly-in" | "dolly-out" | "tracking" | "crane" | "handheld" | "orbit";

export interface StoryboardShot {
  id: string;
  /** 全局连续镜号 */
  number: number;
  shotSize: ShotSize;
  cameraAngle: CameraAngle;
  cameraMove: CameraMove;
  /** 画面描述（图像 prompt 素材） */
  visual: string;
  /** 光线氛围（G18：prompt 组装拼「光线：…」，如「侧逆光，霓虹反光」） */
  lighting?: string;
  /** 表演/情绪指令（G18：prompt 组装拼「表演：…」，空镜可省略） */
  performance?: string;
  /** 台词（可空：音画直出模型并入视频 prompt 音频段） */
  dialogue: string;
  /** 音效（可空，与台词分开成句准确率更高） */
  sfx: string;
  durationSeconds: number;
  /** 一致性关键：引用画布 character/image 节点（非内联外貌文本） */
  characterRefs: string[];
  /** 本镜出场角色姓名（LLM 拆镜输出，confirmReview 自动匹配/建角色节点用；非画布引用，重拆取 LLM 新值） */
  castNames?: string[];
  /** 焦距 mm（可选，prompt 组装时拼 `${mm}mm`） */
  focalLength?: number;
  /** 构图参考→画布图片节点 id（选中态，LLM 不输出）。旧单选字段：仅读取兼容，不再写新值。 */
  compositionRefNodeId?: string;
  /** 构图参考（多选，G16）→画布图片节点 id 列表（选中态，LLM 不输出）。 */
  compositionRefNodeIds?: string[];
  /** 用户编辑过的完整生成提示词（覆盖自动组装；重拆时清空——visual 已变） */
  promptOverride?: string;
  /** 上次生成时使用的源资产快照（角色/构图/场景引用），用于「引用已变，建议重生成」标记 */
  lastGenAssetIds?: string[];
  /** 台词配音结果节点（audio kind，result 边回挂） */
  audioNodeId?: string;
  /** 当前选中的首帧媒体节点（result 边推导候选，此为选中态） */
  firstFrameNodeId?: string;
  /** 与上一镜衔接 */
  continuityFromPrev?: "cut" | "dissolve" | "match-cut";
}

export interface SceneSection {
  id: string;
  /** 场景头 "INT. 天台 - 夜"（地点/时间 chip 从此解析） */
  heading: string;
  /** 一句话概要（拆镜 LLM 输入） */
  synopsis: string;
  /** 场正文（自由文本） */
  body: string;
  /** 引用画布 scene 节点（地点资产） */
  locationRef?: string;
  /** locationRef 节点的图片作为生成画面参考（并入 sourceAssetIds，跨镜背景一致性） */
  locationRefAsReference?: boolean;
  /** 场级 BGM 描述（并入视频 prompt） */
  music?: string;
  characterRefs: string[];
  shots: StoryboardShot[];
  /** 正文已改、shots 需重拆的过期标记 */
  stale?: boolean;
}

export interface Screenplay {
  format: "plain" | "fountain";
  source: string;
}

/** script 节点新 content；旧 { shots: ScriptShot[] } 读取时包默认场 */
export interface ScriptNodeContentV2 {
  kind: "script";
  screenplay?: Screenplay;
  /** 风格资产引用→画布节点 id（选中态，LLM 不输出） */
  styleRefNodeId?: string;
  /** 本脚本产出的画幅（全链路继承：首帧/视频/成片规格化）；缺省 16:9 */
  aspectRatio?: "16:9" | "9:16" | "1:1" | "4:3" | "3:4";
  scenes: SceneSection[];
}

/**
 * 造型工作室参数快照。选项集合/提示词映射的唯一实现处在
 * lib/zhiying/character-studio.ts 的 CHARACTER_STUDIO_SECTIONS；这里只承载序列化形态。
 */
export interface CharacterStyling {
  /** fieldKey → 选中 option value（multi 字段为数组）；缺省/空数组 = 未选。 */
  selections: Record<string, string | string[]>;
  /** 自由文本特征补充（例「眼角美人痣」），原样拼进生成 prompt 尾部。 */
  extra: string;
}

/**
 * 结构化音色绑定：键位对齐 composer audio 参数面
 * （parameters.audio.voice / parameters.audio.referenceAssetId，见 ComposerMediaGenerator）。
 * 台词配音经 shot.characterRefs 找到角色节点后按此透传。
 */
export interface CharacterVoiceBinding {
  /** 音频模型目录 id（listComposerModels("audio") 的 ModelCatalogItem.id）。 */
  modelId?: string;
  /** 模型音名（→ parameters.audio.voice）。 */
  voice?: string;
  /** 克隆参考音频资产 id（→ parameters.audio.referenceAssetId，voice-clone 能力）。 */
  referenceAssetId?: string;
}

export interface CharacterProfile {
  name: string;
  appearance: string;
  personality: string;
  /** 音色展示文案（自由文本）；结构化执行参数在 voice。 */
  voiceRef: string;
  referenceImages: string[];
  /** 造型工作室参数快照（重开回显 + 写入角色资产 metadata）。 */
  styling?: CharacterStyling;
  /** 结构化音色绑定（音色音调页签写入；无绑定时缺省）。 */
  voice?: CharacterVoiceBinding;
  /** 生成设定图的项目资产 id（分镜源图解析 / 跨会话 deliveryUrl 重签入口）。 */
  previewAssetId?: string;
  /** 设定图当前可渲染地址（rehydrate 按 previewAssetId 刷新；勿当长期有效 URL 用）。 */
  previewUrl?: string;
  /** 资产库 character 资产 id（保存时创建/更新；角色节点 ↔ 资产的双向引用）。 */
  characterAssetId?: string;
}

export interface SceneProfile {
  location: string;
  lighting: string;
  mood: string;
  timeOfDay: string;
  referenceImages: string[];
}

export type RichTextDocument = JSONContent & {
  type: "doc";
  content: JSONContent[];
};

export type TextNodeContent = {
  kind: "text";
  /** Kept for legacy clients and card previews. It is derived from `document` when present. */
  body: string;
  /** Last Composer prompt, retained so an error node can retry the same request. */
  prompt?: string;
  /** TipTap JSON only. HTML is never persisted or rendered. */
  document?: RichTextDocument;
  status?: string;
  progress?: number;
  /** Composer submission id for workspace-level polling after Composer unmounts. */
  submissionId?: string;
  /** Y11a K5：画布展示态（字号等）走与 frame 相同的 content.data 写回通道。 */
  data?: Record<string, unknown>;
};

// ---- Video generation types ----

export type VideoGenerationType =
  | "text-to-video"
  | "image-to-video"
  | "first-frame"
  | "last-frame"
  | "first-last-frame"
  | "multi-reference";

export interface VideoReference {
  role: "first-frame" | "last-frame" | "reference" | "style";
  nodeId?: string;
  assetId?: string;
  resolvedUrl?: string;
  /** LibTV1.5 素材职责：自由文本标注（如「定义身材比例与服饰结构」），
   *  随节点 content.references 持久化；生成时并入素材摘要进 prompt。 */
  note?: string;
}

export interface VideoGenerationSettings {
  ratio?: string;
  quality?: string;
  durationSeconds?: number;
  generateAudio?: boolean;
  count?: number;
  cameraMovementId?: string;
}

// ---- Node content types (set by work panels) ----

export type NodeContent =
  | { kind: "script"; shots: ScriptShot[] }
  | ScriptNodeContentV2
  | {
    kind: "image";
      taskId?: string;
      submissionId?: string;
      url?: string;
      base64?: string;
      prompt?: string;
      model?: string;
      /** Generation params persisted on the node */
      ratio?: string;
      resolution?: "1k" | "2k" | "4k";
      count?: number;
      referenceStrength?: number;
      /** Multiple result URLs when count > 1; legacy string[] remains readable. */
      urls?: WorkflowImageAssetValue[];
      /** 结果媒体真实尺寸（onLoad 实测回写），标题行 meta 与适配共用 */
      width?: number;
      height?: number;
      assetIds?: string[];
      status?: string;
      /** Progress 0-100 during generation. */
      progress?: number;
      /** Index of the user-selected "main" image among urls */
      selectedIndex?: number;
    }
  | {
      kind: "video";
      taskId?: string;
      submissionId?: string;
      videoUrl?: string;
      /** 结果媒体真实尺寸（loadedmetadata 实测回写），标题行 meta 与适配共用 */
      width?: number;
      height?: number;
      thumbnailUrl?: string;
      status?: string;
      prompt?: string;
      model?: string;
      /** Generation mode */
      generationType?: VideoGenerationType;
      /** G14：本次结果出自草稿模式（低档模型/低分辨率）→ 节点上露「生成本编」。 */
      draft?: boolean;
      /** G14：草稿提交时用户选定的正片模型（生成本编时沿用）。 */
      finalModelId?: string;
      /** G14：草稿提交时用户选定的正片清晰度（生成本编时沿用）。 */
      finalQuality?: string;
      references?: VideoReference[];
      settings?: VideoGenerationSettings;
      /** Progress 0-100 during generation */
      progress?: number;
      assetIds?: string[];
    }
  | {
      kind: "audio";
      base64?: string;
      format?: string;
      text?: string;
      voice?: string;
      model?: string;
      /** Resolved audio URL (RustFS) */
      audioUrl?: string;
      /** Duration in milliseconds */
      durationMs?: number;
      taskId?: string;
      submissionId?: string;
      status?: string;
      assetIds?: string[];
    }
  | TextNodeContent
  | {
    /** 成片节点（kind: "smart-clip"）：剪辑时间线锚定在节点上，多成片节点 = 一项目多时间线。 */
    kind: "smart-clip";
    /** 剪辑时间线文档（v2 tracks[] 模型，见 components/canvas/script/smart-clip/timeline-model；
        读写边界经 timeline-io 的 migrateTimelineDocument 校验，非法文档不落回显）。 */
    timeline?: unknown;
    /** 初始化时的故事板结构指纹（storyboardRowsKey）：故事板变更 → 编辑器顶「结构有更新」提示。 */
    storyboardKey?: string;
  }
  | { kind: "character"; profile: CharacterProfile }
  | { kind: "scene"; profile: SceneProfile }
  | {
      /** 扩展节点 kind 的最小内容分支：批次私有 JSON payload 原样往返；
          具体字段由该 kind 批次落地时在共享收口处收窄为具名字段。 */
      kind: "art-critique" | "batch-table" | "chart" | "colorgrade" | "compare" | "config"
        | "drawing" | "frame" | "html" | "markdown" | "media-conversion" | "panorama" | "skill" | "svg";
      data?: Record<string, unknown>;
    };

// ---- Node group (multi-select打组) ----

export type NodeGroupKind = "pile" | "storyboard" | "reference";

export interface NodeGroup {
  id: string;
  title: string;
  nodeIds: WorkflowNodeId[];
  collapsed: boolean;
  /**
   * 组语义：pile = 堆叠；storyboard = 分镜组（order 记录镜头顺序）；
   * reference = 引用组（整组作为下游参考输入）；普通分组无此字段。
   * 旧数据缺 kind 时按普通组处理。
   */
  kind?: NodeGroupKind;
  /** 分镜组镜头顺序（按 x、同列按 y 派生）；仅 storyboard 组使用。 */
  order?: WorkflowNodeId[];
}


export interface WorkflowEdge {
  id: WorkflowEdgeId;
  kind: WorkflowEdgeKind;
  source: WorkflowPortRef;
  target: WorkflowPortRef;
  label: string;
  note: string;
  /** Stable Composer reference badge/order for this target node. */
  referenceOrdinal?: number;
}

export interface WorkflowDocument {
  schemaVersion: typeof WORKFLOW_SCHEMA_VERSION;
  projectId: string;
  title: string;
  prompt: string;
  updatedAt: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  groups?: NodeGroup[];
  /** Monotonic counter for LibTV-style auto-numbered text nodes. */
  textNodeSequence?: number;
}

// ---- Try actions (empty-state quick shortcuts on node cards) ----

export type TryActionKind =
  | "open-text-editor"
  | "create-video"
  | "create-image"
  | "create-audio"
  | "audio-to-video"
  /** 当前节点打开 Composer（同类型空态「文生图/合成」等）。 */
  | "open-composer"
  /** 当前节点上传本地媒体（图/视频/音频）。 */
  | "upload-media";

export interface NodeTryAction {
  label: string;
  /** Tailwind bg-gradient-to-r classes for gradient text rendering */
  gradient: string;
  action: TryActionKind;
}

export interface WorkflowNodeTemplate {
  kind: WorkflowNodeKind;
  label: string;
  subtitle: string;
  summary: string;
  detail: string;
  tags: string[];
  metrics: WorkflowMetric[];
  actions: WorkflowAction[];
  preview: WorkflowPreview;
  box: Pick<WorkflowBox, "width" | "height">;
  menuHint: string;
  /** Quick-start actions shown in the empty-state card */
  tryActions: ReadonlyArray<NodeTryAction>;
  /** Placeholder text for the node's Composer input */
  composerPlaceholder: string;
  /** Determines which Composer variant renders for this node type */
  composerMode: "text" | "image" | "video" | "audio" | "instruction" | "none";
  /** Top toolbar variant shown when node is selected */
  topToolbar?: "image" | "video";
}

export interface AddWorkflowNodeOptions {
  connectFromNodeId?: WorkflowNodeId;
  /** W2b：规划期先铸 id——同批次后续 op（连线等）引用的就是这个实体。缺省随机生成。 */
  nodeId?: WorkflowNodeId;
  title?: string;
  subtitle?: string;
  summary?: string;
  detail?: string;
  tags?: string[];
  metrics?: WorkflowMetric[];
  preview?: WorkflowPreview;
  config?: Record<string, string | number | boolean | string[]>;
  status?: WorkflowNodeStatus;
  /** Preserve node payload on duplicate / agent spawn. */
  content?: NodeContent;
}

export interface AppendDirectorVideoExportInput {
  exportId: string;
  storageUri: string;
  fileName: string;
  mimeType: string;
  durationMs: number;
  fps: number;
  width: number;
  height: number;
  cameraPath: Array<{ fov: number; position: number[]; target: number[] }>;
  exportedAt?: string;
}

export interface AppendDirectorVideoExportResult {
  workflow: WorkflowDocument;
  nodeId?: WorkflowNodeId;
  edgeId?: WorkflowEdgeId;
  appended: boolean;
}
