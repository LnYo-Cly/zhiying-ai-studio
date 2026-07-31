import type { JSONContent } from "@tiptap/core";
import type { Route } from "@/lib/zhiying/route-editor";

export const WORKFLOW_SCHEMA_VERSION = 1 as const;
export const WORKFLOW_STORAGE_KEY = "zhiying:m1:workflow:v1";

export type WorkflowNodeId = `node_${string}`;
export type WorkflowEdgeId = `edge_${string}`;

export type WorkflowNodeKind = "start" | "character" | "scene" | "director" | "shot" | "image" | "video" | "script" | "text" | "audio" | "end";
export type WorkflowEdgeKind = "reference" | "continuity" | "compose" | "result";
export type WorkflowPortSide = "input" | "output";
export type WorkflowNodeStatus = "default" | "active" | "success" | "generating" | "error";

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

/** A serializable 3D director project owned by the workflow host. */
export interface DirectorProjectSnapshot {
  format: "3d-director-desk-project";
  schemaVersion: number;
  exportedAt: string;
  project: Record<string, unknown>;
}

/** An immutable video artifact produced by one director-desk export. */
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
  kind: WorkflowNodeKind;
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
  visible?: boolean;
  config: Record<string, string | number | boolean | string[]>;
  /** Type-specific content set by the node work panel (generation result, edited data, etc.). */
  content?: NodeContent;
  directorReferenceVideo?: DirectorReferenceVideoMeta;
  /** Persisted character route authored in the linked 3D director desk. */
  directorRoute?: Route;
  /** Host-owned serialized project for this director node. */
  directorProject?: DirectorProjectSnapshot;
  /** Present only on immutable video result nodes emitted by a director export. */
  directorExport?: DirectorVideoExport;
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

export interface CharacterProfile {
  name: string;
  appearance: string;
  personality: string;
  voiceRef: string;
  referenceImages: string[];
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
  /** TipTap JSON only. HTML is never persisted or rendered. */
  document?: RichTextDocument;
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
  | {
      kind: "image";
      url?: string;
      base64?: string;
      prompt?: string;
      model?: string;
      /** Generation params persisted on the node */
      ratio?: string;
      resolution?: "1k" | "2k" | "4k";
      count?: number;
      /** Multiple result URLs when count > 1 */
      urls?: string[];
      /** Index of the user-selected "main" image among urls */
      selectedIndex?: number;
    }
  | {
      kind: "video";
      taskId?: string;
      videoUrl?: string;
      thumbnailUrl?: string;
      status?: string;
      prompt?: string;
      /** Generation mode */
      generationType?: VideoGenerationType;
      references?: VideoReference[];
      settings?: VideoGenerationSettings;
      /** Progress 0-100 during generation */
      progress?: number;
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
    }
  | TextNodeContent
  | { kind: "character"; profile: CharacterProfile }
  | { kind: "scene"; profile: SceneProfile };

// ---- Node group (multi-select打组) ----

export interface NodeGroup {
  id: string;
  title: string;
  nodeIds: WorkflowNodeId[];
  collapsed: boolean;
}

const richTextBlockNodeTypes = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
]);

const richTextNodeTypes = new Set([
  "doc",
  "text",
  "hardBreak",
  "horizontalRule",
  ...richTextBlockNodeTypes,
]);

const richTextMarkTypes = new Set(["bold", "italic", "strike", "code"]);

export function createRichTextDocument(body = ""): RichTextDocument {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  return {
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

export function getRichTextDocument(content: TextNodeContent | undefined): RichTextDocument {
  return content?.document ?? createRichTextDocument(content?.body ?? "");
}

export function extractRichTextPlainText(document: JSONContent): string {
  let result = "";

  function visit(node: JSONContent) {
    if (node.type === "text" && typeof node.text === "string") {
      result += node.text;
      return;
    }
    if (node.type === "hardBreak") {
      result += "\n";
      return;
    }

    node.content?.forEach(visit);
    if (node.type && richTextBlockNodeTypes.has(node.type) && result && !result.endsWith("\n")) {
      result += "\n";
    }
  }

  visit(document);
  return result.replace(/\n{3,}/g, "\n\n").trim();
}

export function createTextNodeContent(document: RichTextDocument): TextNodeContent {
  return {
    kind: "text",
    body: extractRichTextPlainText(document),
    document,
  };
}

export function getTextContentPlainText(content: NodeContent | undefined): string {
  if (content?.kind !== "text") return "";
  return content.document ? extractRichTextPlainText(content.document) : content.body;
}

export interface WorkflowEdge {
  id: WorkflowEdgeId;
  kind: WorkflowEdgeKind;
  source: WorkflowPortRef;
  target: WorkflowPortRef;
  label: string;
  note: string;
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
}

// ---- Try actions (empty-state quick shortcuts on node cards) ----

export type TryActionKind =
  | "open-text-editor"
  | "create-video"
  | "create-image"
  | "create-audio"
  | "audio-to-video";

export interface NodeTryAction {
  label: string;
  /** Tailwind bg-gradient-to-r classes for gradient text rendering */
  gradient: string;
  action: TryActionKind;
}

export interface WorkflowNodeTemplate {
  kind: Exclude<WorkflowNodeKind, "start" | "end">;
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
  /** Optional badge shown in node menus */
  menuBadge?: "Beta" | "NEW";
  /** Quick-start actions shown in the empty-state card */
  tryActions: ReadonlyArray<NodeTryAction>;
  /** Placeholder text for the node's Composer input */
  composerPlaceholder: string;
  /** Determines which Composer variant renders for this node type */
  composerMode: "text" | "image" | "video" | "audio" | "none";
  /** Top toolbar variant shown when node is selected */
  topToolbar?: "image" | "video";
}

export interface AddWorkflowNodeOptions {
  connectFromNodeId?: WorkflowNodeId;
  title?: string;
  subtitle?: string;
  summary?: string;
  detail?: string;
  tags?: string[];
  metrics?: WorkflowMetric[];
  preview?: WorkflowPreview;
  config?: Record<string, string | number | boolean | string[]>;
  status?: WorkflowNodeStatus;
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

export const workflowNodeTemplates = [
  {
    kind: "character",
    label: "角色卡",
    subtitle: "全剧新角色 / 既有角色新形象",
    summary: "三视图、表情、服装先锁定，再一路喂给分镜和视频候选。",
    detail: "角色节点是整个画布的一致性锚点，负责把形象、姿态、服饰、音色指针收拢成可复用的角色资产。",
    tags: ["三视图", "表情", "服装"],
    metrics: [
      { label: "参考图", value: "6" },
      { label: "锁定", value: "已启用" },
    ],
    actions: [
      { id: "lock", label: "锁定角色", hint: "将角色资产固定到后续分镜", kind: "secondary" },
      { id: "inject", label: "注入分镜", hint: "把角色引用推给脚本与分镜", kind: "primary" },
    ],
    preview: {
      kind: "image-grid",
      assets: [],
      caption: "角色三视图 / 表情 / 服装",
    },
    box: { width: 196, height: 146 },
    menuHint: "角色一致性锚点",
    tryActions: [],
    composerPlaceholder: "描述角色形象、性格与设定…",
    composerMode: "none" as const,
  },
  {
    kind: "scene",
    label: "场景卡",
    subtitle: "地点 / 光线 / 镜头空间",
    summary: "把空间方向、主光源、氛围和镜头规则先锁住。",
    detail: "场景节点承载背景、空间关系、光照气氛和镜头运动的约束，确保同一场景在多个分镜里保持稳定。",
    tags: ["天台", "雨夜", "霓虹"],
    metrics: [
      { label: "空间", value: "锁定" },
      { label: "光线", value: "冷色" },
    ],
    actions: [
      { id: "light", label: "调光", hint: "微调主光源和氛围光", kind: "secondary" },
      { id: "lock", label: "锁定场景", hint: "固定场景空间规则", kind: "primary" },
    ],
    preview: {
      kind: "image",
      assets: [],
      caption: "场景背景 / 主光源 / 氛围",
    },
    box: { width: 184, height: 126 },
    menuHint: "地点与光线约束",
    tryActions: [],
    composerPlaceholder: "描述场景地点、光线与氛围…",
    composerMode: "none" as const,
  },
  {
    kind: "shot",
    label: "分镜脚本",
    subtitle: "脚本拆镜 / 节奏控制",
    summary: "把一段剧情拆成可执行镜头，再把首尾帧串起来。",
    detail: "分镜节点是创作粒度的最小闭环，负责接收脚本上下文、角色锚点和场景规则，然后拆出镜头节奏与生成参数。",
    tags: ["首帧", "尾帧", "模型偏好"],
    metrics: [
      { label: "时长", value: "5s" },
      { label: "模型", value: "Auto" },
    ],
    actions: [
      { id: "generate", label: "生成候选", hint: "提交当前分镜的候选生成", kind: "primary" },
      { id: "duplicate", label: "复制分镜", hint: "基于当前镜头拷贝一个新镜头", kind: "secondary" },
    ],
    preview: {
      kind: "text",
      text: "雨夜天台短剧，角色在护栏边回头，镜头缓慢推进。",
      caption: "Shot 01 · 30s 拆镜",
    },
    box: { width: 198, height: 136 },
    menuHint: "脚本拆镜与节奏",
    tryActions: [],
    composerPlaceholder: "描述分镜内容、动作与情感…",
    composerMode: "none" as const,
  },
  {
    kind: "image",
    label: "图片节点",
    subtitle: "图生图 / 三视图 / 风格参考",
    summary: "风格图、首帧草图、局部细节都可以当参考层。",
    detail: "图片参考节点负责视觉参考层，可以喂给分镜、视频候选和脚本汇聚节点，帮助模型稳定服饰、构图和风格。",
    tags: ["风格", "首帧", "高清"],
    metrics: [
      { label: "参考", value: "3" },
      { label: "来源", value: "本地" },
    ],
    actions: [
      { id: "reference", label: "设为参考", hint: "把当前图片设为统一参考层", kind: "secondary" },
      { id: "hd", label: "图片高清", hint: "进入高清/修复流程", kind: "primary" },
    ],
    preview: {
      kind: "stack",
      assets: [],
      caption: "拖入参考图或上传",
    },
    box: { width: 176, height: 200 },
    menuHint: "图生图与参考图",
    tryActions: [
      { label: "上传参考图", gradient: "from-[#7dd3fc] to-[#a78bfa]", action: "create-image" as const },
      { label: "文生图", gradient: "from-[#fbbf24] to-[#f472b6]", action: "create-image" as const },
    ],
    composerPlaceholder: "描述要生成的图片内容…",
    composerMode: "image" as const,
    topToolbar: "image" as const,
  },
  {
    kind: "director",
    label: "3D导演台",
    subtitle: "站位 / 姿态 / 机位 / 参考帧",
    summary: "进入完整 3D 导演空间，摆好人物、场景和机位后拍摄参考图。",
    detail: "3D导演台节点承接角色、场景、全景图和参考图，输出构图参考帧、机位数据和工程 JSON，再喂给分镜与视频生成节点。",
    tags: ["3D预演", "机位", "参考帧"],
    metrics: [
      { label: "参考帧", value: "0" },
      { label: "工程", value: "未保存" },
    ],
    actions: [
      { id: "open", label: "进入导演台", hint: "打开完整 3D 导演台", kind: "primary" },
      { id: "send", label: "发送参考帧", hint: "把截图输出给下游视频节点", kind: "secondary" },
    ],
    preview: {
      kind: "image",
      assets: [],
      caption: "3D blocking / camera reference",
    },
    box: { width: 196, height: 142 },
    menuHint: "3D预演与机位参考",
    tryActions: [],
    composerPlaceholder: "",
    composerMode: "none" as const,
  },
  {
    kind: "video",
    label: "视频生成",
    subtitle: "Seedance / Kling 候选",
    summary: "承接生成结果与快选，最后把尾帧回写给下一镜。",
    detail: "视频候选节点负责承接多模型结果、展示一致性和连续性分数，并把采用结果回流给脚本和下一镜。",
    tags: ["3 候选", "连续性", "可采用"],
    metrics: [
      { label: "一致性", value: "91" },
      { label: "连续性", value: "86" },
    ],
    actions: [
      { id: "accept", label: "采用结果", hint: "锁定当前候选并回写尾帧", kind: "primary" },
      { id: "reroll", label: "重抽候选", hint: "再次拉一轮候选结果", kind: "secondary" },
    ],
    preview: {
      kind: "video",
      assets: [],
      scores: [
        { label: "一致", value: "91" },
        { label: "连贯", value: "86" },
      ],
      caption: "Seedance / Kling · 3 候选",
    },
    box: { width: 210, height: 200 },
    menuHint: "视频候选与快选",
    tryActions: [
      { label: "首尾帧生成视频", gradient: "from-[#f472b6] to-[#a78bfa]", action: "create-video" as const },
      { label: "首帧生成视频", gradient: "from-[#22d3ee] to-[#4ade80]", action: "create-video" as const },
    ],
    composerPlaceholder: "描述你想要生成的画面内容，@引用素材",
    composerMode: "video" as const,
    topToolbar: "video" as const,
  },
  {
    kind: "script",
    label: "脚本汇聚",
    subtitle: "多输入汇总 / 上下文收口",
    summary: "把角色、场景、参考图和分镜上下文收束成脚本输入。",
    detail: "脚本汇聚节点允许多入，用来把分散资产合成统一上下文，再把结果回写给分镜与视频候选。",
    tags: ["多输入", "上下文", "回写"],
    metrics: [
      { label: "输入", value: "多入" },
      { label: "结果", value: "可回写" },
    ],
    actions: [
      { id: "compose", label: "生成脚本", hint: "把输入资产收束成脚本上下文", kind: "primary" },
      { id: "writeback", label: "回写分镜", hint: "把脚本结果推回到分镜", kind: "secondary" },
    ],
    preview: {
      kind: "text",
      text: "多输入汇总后输出一段可执行脚本，继续喂给分镜与视频候选。",
      caption: "允许多入的汇聚节点",
    },
    box: { width: 200, height: 132 },
    menuHint: "多输入汇聚",
    tryActions: [],
    composerPlaceholder: "描述剧情、场景或角色设定…",
    composerMode: "text" as const,
  },
  {
    kind: "text",
    label: "文本",
    subtitle: "剧情大纲 / 角色描述 / 提示词",
    summary: "纯文本输入节点，作为创作链路的最上游。",
    detail: "文本节点是画布的数据源起点，可以输入剧情大纲、角色描述、场景说明或任何文字内容，供下游节点消费。",
    tags: ["大纲", "描述"],
    metrics: [
      { label: "字数", value: "0" },
    ],
    actions: [],
    preview: {
      kind: "text",
      text: "在这里输入文本内容…",
      caption: "文本输入",
    },
    box: { width: 176, height: 190 },
    menuHint: "纯文本输入",
    tryActions: [
      { label: "自己编写内容", gradient: "from-[#7dd3fc] to-[#a78bfa]", action: "open-text-editor" as const },
      { label: "文生视频", gradient: "from-[#f472b6] to-[#fb923c]", action: "create-video" as const },
      { label: "图片反推提示词", gradient: "from-[#4ade80] to-[#22d3ee]", action: "create-image" as const },
      { label: "文字生音乐", gradient: "from-[#fbbf24] to-[#f472b6]", action: "create-audio" as const },
    ],
    composerPlaceholder: "写下你想讲的故事、场景或角色设定。例如：一个来自未来的机器人，在城市屋顶看星星。",
    composerMode: "text" as const,
  },
  {
    kind: "audio",
    label: "音频",
    subtitle: "语音合成 / 台词配音 / 旁白",
    summary: "文字转语音或上传音频，为视频节点提供音轨。",
    detail: "音频节点接收文本输入，通过 TTS 合成语音，或直接上传本地音频文件。输出可连接到视频节点作为音轨。",
    tags: ["TTS", "配音", "旁白"],
    metrics: [
      { label: "时长", value: "0s" },
      { label: "状态", value: "空" },
    ],
    actions: [
      { id: "generate", label: "合成语音", hint: "通过 TTS 合成配音", kind: "primary" },
    ],
    preview: {
      kind: "text",
      text: "点击合成语音或上传音频文件",
      caption: "音频节点",
    },
    box: { width: 176, height: 190 },
    menuHint: "语音合成与配音",
    tryActions: [
      { label: "音频生视频", gradient: "from-[#fb923c] to-[#f472b6]", action: "audio-to-video" as const },
    ],
    composerPlaceholder: "输入要合成的文本",
    composerMode: "audio" as const,
  },
] satisfies ReadonlyArray<WorkflowNodeTemplate>;

const workflowNodeTemplateMap = new Map(workflowNodeTemplates.map((template) => [template.kind, template]));

export function createEmptyWorkflow(): WorkflowDocument {
  const now = "2026-07-06T00:00:00.000Z";
  const projectId = createStableWorkflowId("workflow", "empty");
  const startNode = createSystemNode("start", { x: 300, y: 252 }, createStableWorkflowId("node", "empty", "start"));
  const endNode = createSystemNode("end", { x: 1160, y: 252 }, createStableWorkflowId("node", "empty", "end"));

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId,
    title: "未命名项目",
    prompt: "",
    updatedAt: now,
    nodes: [startNode, endNode],
    edges: [],
  };
}

export function createSeedWorkflow(prompt: string): WorkflowDocument {
  const now = "2026-07-06T00:00:00.000Z";
  const projectId = createStableWorkflowId("workflow", prompt);

  const startNode = createSystemNode("start", { x: 300, y: 252 }, createStableWorkflowId("node", prompt, "start"));
  const characterNode = createNodeFromTemplate(
    "character",
    { x: 470, y: 72 },
    {
      config: {
        role: "female-lead",
        referenceSet: ["three-view", "expression", "costume"],
      },
    },
    createStableWorkflowId("node", prompt, "character")
  );
  const sceneNode = createNodeFromTemplate(
    "scene",
    { x: 360, y: 286 },
    {
      config: {
        location: "rooftop",
        mood: "rainy-night",
      },
    },
    createStableWorkflowId("node", prompt, "scene")
  );
  const imageNode = createNodeFromTemplate(
    "image",
    { x: 330, y: 486 },
    {
      config: {
        referenceType: "style-board",
      },
    },
    createStableWorkflowId("node", prompt, "image")
  );
  const directorNode = createNodeFromTemplate(
    "director",
    { x: 700, y: 490 },
    {
      config: {
        source: "LnYo-Cly/storyai-3d-director-desk",
        instance: "main",
      },
    },
    createStableWorkflowId("node", prompt, "director")
  );
  const scriptNode = createNodeFromTemplate(
    "script",
    { x: 710, y: 252 },
    {
      summary: "把角色、场景和参考图收束成可执行脚本。",
      detail: "多输入汇聚后形成分镜输入，再继续推给视频候选。",
      config: {
        prompt,
      },
    },
    createStableWorkflowId("node", prompt, "script")
  );
  const shotNode = createNodeFromTemplate(
    "shot",
    { x: 1010, y: 376 },
    {
      summary: "分镜拆解完成，等候生成候选。",
      detail: prompt,
      config: {
        prompt,
        targetSeconds: 30,
        modelPreference: "auto",
      },
    },
    createStableWorkflowId("node", prompt, "shot")
  );
  const videoNode = createNodeFromTemplate(
    "video",
    { x: 1030, y: 94 },
    {
      config: {
        provider: "Chatfire",
        candidateCount: 3,
      },
    },
    createStableWorkflowId("node", prompt, "video")
  );
  const endNode = createSystemNode("end", { x: 1160, y: 252 }, createStableWorkflowId("node", prompt, "end"));

  const nodes = [startNode, characterNode, sceneNode, imageNode, directorNode, scriptNode, shotNode, videoNode, endNode];

  const edges = [
    buildEdge(startNode.id, scriptNode.id, "compose", "入口", "隐藏入口只存在于 workflow schema", createStableWorkflowId("edge", prompt, "start-script")),
    buildEdge(characterNode.id, scriptNode.id, "reference", "角色参考", "角色资产收口到脚本上下文", createStableWorkflowId("edge", prompt, "character-script")),
    buildEdge(sceneNode.id, scriptNode.id, "reference", "场景参考", "场景规则和光线信息注入脚本", createStableWorkflowId("edge", prompt, "scene-script")),
    buildEdge(imageNode.id, scriptNode.id, "reference", "图片参考", "风格图和参考图一起喂给脚本", createStableWorkflowId("edge", prompt, "image-script")),
    buildEdge(sceneNode.id, directorNode.id, "reference", "空间预演", "场景底图进入 3D 导演台", createStableWorkflowId("edge", prompt, "scene-director")),
    buildEdge(characterNode.id, directorNode.id, "reference", "角色站位", "角色资产进入 3D 导演台做站位与姿态", createStableWorkflowId("edge", prompt, "character-director")),
    buildEdge(directorNode.id, shotNode.id, "reference", "构图参考", "3D 导演台输出参考帧与机位给分镜", createStableWorkflowId("edge", prompt, "director-shot")),
    buildEdge(scriptNode.id, shotNode.id, "compose", "脚本拆镜", "脚本输出到分镜节点", createStableWorkflowId("edge", prompt, "script-shot")),
    buildEdge(shotNode.id, videoNode.id, "continuity", "首尾帧连续", "分镜结果继续推给视频候选", createStableWorkflowId("edge", prompt, "shot-video")),
    buildEdge(videoNode.id, endNode.id, "result", "结果收口", "隐藏结束锚点收口最终结果", createStableWorkflowId("edge", prompt, "video-end")),
  ];

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId,
    title: "未命名项目",
    prompt,
    updatedAt: now,
    nodes,
    edges,
  };
}

export function serializeWorkflow(workflow: WorkflowDocument) {
  return JSON.stringify(workflow, (key, value) => key === "availableInSession" ? false : value, 2);
}

export function parseWorkflow(rawValue: string | null): WorkflowDocument | null {
  if (!rawValue) return null;

  try {
    const value: unknown = JSON.parse(rawValue);
    if (!isRecord(value) || value.schemaVersion !== WORKFLOW_SCHEMA_VERSION) return null;
    if (typeof value.projectId !== "string" || typeof value.title !== "string" || typeof value.prompt !== "string" || typeof value.updatedAt !== "string") return null;
    if (!Array.isArray(value.nodes) || !value.nodes.every(isWorkflowNode) || !Array.isArray(value.edges) || !value.edges.every(isWorkflowEdge)) return null;
    return {
      ...(value as unknown as WorkflowDocument),
      nodes: (value.nodes as WorkflowNode[]).map((node) =>
        node.directorRoute
          ? { ...node, directorRoute: normalizeDirectorRoute(node.directorRoute)! }
          : node
      ),
    };
  } catch {
    return null;
  }
}

export type WorkflowStorage = Pick<Storage, "getItem" | "setItem">;

export function loadWorkflow(storage: WorkflowStorage, projectId: string) {
  const workflow = parseWorkflow(storage.getItem(getWorkflowStorageKey(projectId)));
  if (workflow?.projectId === projectId) return workflow;

  const legacyWorkflow = parseWorkflow(storage.getItem(WORKFLOW_STORAGE_KEY));
  return legacyWorkflow?.projectId === projectId ? legacyWorkflow : null;
}

export function saveWorkflow(storage: WorkflowStorage, workflow: WorkflowDocument, now = new Date()) {
  storage.setItem(getWorkflowStorageKey(workflow.projectId), serializeWorkflow({ ...workflow, updatedAt: now.toISOString() }));
}

function getWorkflowStorageKey(projectId: string) {
  return `${WORKFLOW_STORAGE_KEY}:${projectId}`;
}

export function getWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return workflow.nodes.find((node) => node.id === nodeId);
}

export function getWorkflowEdge(workflow: WorkflowDocument, edgeId: WorkflowEdgeId) {
  return workflow.edges.find((edge) => edge.id === edgeId);
}

export function getWorkflowVisibleNodes(workflow: WorkflowDocument) {
  return workflow.nodes.filter(isRenderableNode);
}

export function getWorkflowVisibleEdges(workflow: WorkflowDocument) {
  const visibleNodeIds = new Set(getWorkflowVisibleNodes(workflow).map((node) => node.id));
  return workflow.edges.filter((edge) => visibleNodeIds.has(edge.source.nodeId) && visibleNodeIds.has(edge.target.nodeId));
}

export function getWorkflowNodeEdges(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return {
    incoming: workflow.edges.filter((edge) => edge.target.nodeId === nodeId),
    outgoing: workflow.edges.filter((edge) => edge.source.nodeId === nodeId),
  };
}

export function getWorkflowSummary(workflow: WorkflowDocument) {
  const visibleNodes = getWorkflowVisibleNodes(workflow);
  return {
    nodes: visibleNodes.length,
    edges: getWorkflowVisibleEdges(workflow).length,
    hiddenAnchors: workflow.nodes.length - visibleNodes.length,
    kinds: workflowNodeTemplates.reduce<Record<string, number>>((accumulator, template) => {
      accumulator[template.kind] = visibleNodes.filter((node) => node.kind === template.kind).length;
      return accumulator;
    }, {}),
  };
}

export function addWorkflowNode(
  workflow: WorkflowDocument,
  kind: WorkflowNodeTemplate["kind"],
  position: WorkflowPoint,
  options: AddWorkflowNodeOptions = {}
) {
  const template = workflowNodeTemplateMap.get(kind);

  if (!template) {
    return {
      workflow,
      nodeId: undefined as WorkflowNodeId | undefined,
      edgeId: undefined as WorkflowEdgeId | undefined,
    };
  }

  const nodeId = createWorkflowId("node") as WorkflowNodeId;
  const node = createNodeFromTemplate(kind, position, {
    title: options.title,
    subtitle: options.subtitle,
    summary: options.summary,
    detail: options.detail,
    tags: options.tags,
    metrics: options.metrics,
    preview: options.preview,
    config: options.config,
    status: options.status,
  }, nodeId);

  const nextWorkflow: WorkflowDocument = {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: [...workflow.nodes, node],
    edges: [...workflow.edges],
  };

  let edgeId: WorkflowEdgeId | undefined;

  if (options.connectFromNodeId) {
    const connected = connectWorkflowNodes(nextWorkflow, options.connectFromNodeId, nodeId);
    nextWorkflow.nodes = connected.workflow.nodes;
    nextWorkflow.edges = connected.workflow.edges;
    edgeId = connected.edgeId;
  }

  return {
    workflow: nextWorkflow,
    nodeId,
    edgeId,
  };
}

/**
 * Adds one durable video result for a completed director export. Replaying the
 * same export id repairs a missing result edge but never creates a second node.
 */
export function appendDirectorVideoExport(
  workflow: WorkflowDocument,
  directorNodeId: WorkflowNodeId,
  input: AppendDirectorVideoExportInput
): AppendDirectorVideoExportResult {
  const director = getWorkflowNode(workflow, directorNodeId);
  const exportId = input.exportId.trim();
  const storageUri = input.storageUri.trim();

  if (!director || director.kind !== "director" || !exportId || !storageUri) {
    return { workflow, appended: false };
  }

  const existingNode = workflow.nodes.find(
    (node) => node.directorExport?.exportId === exportId && node.directorExport.sourceDirectorNodeId === directorNodeId
  );
  if (existingNode) {
    const existingEdge = workflow.edges.find(
      (edge) => edge.source.nodeId === directorNodeId && edge.target.nodeId === existingNode.id && edge.kind === "result"
    );
    if (existingEdge) {
      return { workflow, nodeId: existingNode.id, edgeId: existingEdge.id, appended: false };
    }

    const repairedEdge = buildEdge(
      directorNodeId,
      existingNode.id,
      "result",
      "导出结果",
      "3D 导演台导出的不可变视频结果"
    );
    return {
      workflow: { ...workflow, updatedAt: new Date().toISOString(), edges: [...workflow.edges, repairedEdge] },
      nodeId: existingNode.id,
      edgeId: repairedEdge.id,
      appended: false,
    };
  }

  const exportedAt = input.exportedAt ?? new Date().toISOString();
  const existingExports = workflow.nodes.filter(
    (node) => node.directorExport?.sourceDirectorNodeId === directorNodeId
  );
  const position = getDirectorExportPosition(workflow, director, existingExports.length);
  const exportSnapshot: DirectorVideoExport = {
    exportId,
    sourceDirectorNodeId: directorNodeId,
    storageUri,
    fileName: input.fileName,
    mimeType: input.mimeType,
    durationMs: input.durationMs,
    fps: input.fps,
    width: input.width,
    height: input.height,
    cameraPath: input.cameraPath.map((point) => ({
      fov: point.fov,
      position: [...point.position],
      target: [...point.target],
    })),
    exportedAt,
  };
  const resultNumber = existingExports.length + 1;
  const resultNode = createNodeFromTemplate(
    "video",
    position,
    {
      title: `${director.title} · 成片 ${String(resultNumber).padStart(2, "0")}`,
      subtitle: "3D 导演台导出结果",
      summary: "已归档的 3D 运镜参考视频，后续修改导演台不会回写此结果。",
      detail: `导出时间：${exportedAt}`,
      metrics: [
        { label: "时长", value: `${Math.round(input.durationMs / 100) / 10}s` },
        { label: "状态", value: "已归档" },
      ],
      preview: { kind: "video", caption: "3D 运镜结果" },
      config: {
        provider: "3D 导演台",
        sourceDirectorNodeId: directorNodeId,
        directorExportId: exportId,
        storageUri,
        immutable: true,
        exportNumber: resultNumber,
      },
      status: "success",
    }
  );
  const videoNode: WorkflowNode = {
    ...resultNode,
    directorExport: exportSnapshot,
    directorReferenceVideo: {
      fileName: exportSnapshot.fileName,
      mimeType: exportSnapshot.mimeType,
      durationMs: exportSnapshot.durationMs,
      fps: exportSnapshot.fps,
      width: exportSnapshot.width,
      height: exportSnapshot.height,
      cameraPath: exportSnapshot.cameraPath,
      availableInSession: false,
    },
    content: { kind: "video", status: "completed" },
  };
  const edge = buildEdge(
    directorNodeId,
    videoNode.id,
    "result",
    "导出结果",
    "3D 导演台导出的不可变视频结果"
  );

  return {
    workflow: {
      ...workflow,
      updatedAt: new Date().toISOString(),
      nodes: [...workflow.nodes, videoNode],
      edges: [...workflow.edges, edge],
    },
    nodeId: videoNode.id,
    edgeId: edge.id,
    appended: true,
  };
}

function getDirectorExportPosition(workflow: WorkflowDocument, director: WorkflowNode, exportIndex: number): WorkflowPoint {
  const template = workflowNodeTemplateMap.get("video");
  if (!template) return { x: director.box.x + director.box.width + 96, y: director.box.y };

  const gap = 32;
  const base = {
    x: director.box.x + director.box.width + 96,
    y: director.box.y,
  };
  const rowsPerColumn = 5;

  for (let offset = 0; ; offset += 1) {
    const slot = exportIndex + offset;
    const candidate = {
      x: base.x + Math.floor(slot / rowsPerColumn) * (template.box.width + 64),
      y: base.y + (slot % rowsPerColumn) * (template.box.height + 48),
    };
    const candidateBox = { ...candidate, ...template.box };
    const overlaps = getWorkflowVisibleNodes(workflow).some((node) => boxesOverlap(candidateBox, node.box, gap));
    if (!overlaps) return candidate;
  }
}

function boxesOverlap(left: WorkflowBox, right: WorkflowBox, gap: number) {
  return left.x - gap < right.x + right.width
    && left.x + left.width + gap > right.x
    && left.y - gap < right.y + right.height
    && left.y + left.height + gap > right.y;
}

export function connectWorkflowNodes(
  workflow: WorkflowDocument,
  sourceNodeId: WorkflowNodeId,
  targetNodeId: WorkflowNodeId,
  kind?: WorkflowEdgeKind
) {
  if (sourceNodeId === targetNodeId) {
    return {
      workflow,
      edgeId: undefined as WorkflowEdgeId | undefined,
    };
  }

  const source = getWorkflowNode(workflow, sourceNodeId);
  const target = getWorkflowNode(workflow, targetNodeId);

  if (!source || !target || !isRenderableNode(source) || !isRenderableNode(target)) {
    return {
      workflow,
      edgeId: undefined as WorkflowEdgeId | undefined,
    };
  }

  const edgeKind = kind ?? inferWorkflowEdgeKind(source.kind, target.kind);
  const existing = workflow.edges.find(
    (edge) =>
      edge.source.nodeId === sourceNodeId &&
      edge.target.nodeId === targetNodeId &&
      edge.kind === edgeKind
  );

  if (existing) {
    return {
      workflow,
      edgeId: existing.id,
    };
  }

  const edge: WorkflowEdge = {
    id: createWorkflowId("edge") as WorkflowEdgeId,
    kind: edgeKind,
    source: { nodeId: sourceNodeId, side: "output" },
    target: { nodeId: targetNodeId, side: "input" },
    label: describeWorkflowEdgeKind(edgeKind),
    note: buildEdgeNote(source.kind, target.kind, edgeKind),
  };

  return {
    workflow: {
      ...workflow,
      updatedAt: new Date().toISOString(),
      edges: [...workflow.edges, edge],
    },
    edgeId: edge.id,
  };
}

export function removeWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.filter((node) => node.id !== nodeId),
    edges: workflow.edges.filter((edge) => edge.source.nodeId !== nodeId && edge.target.nodeId !== nodeId),
  };
}

export function removeWorkflowEdge(workflow: WorkflowDocument, edgeId: WorkflowEdgeId) {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    edges: workflow.edges.filter((edge) => edge.id !== edgeId),
  };
}

export function getWorkflowNodeTemplate(kind: WorkflowNodeTemplate["kind"]) {
  return workflowNodeTemplateMap.get(kind);
}

export function inferWorkflowEdgeKind(sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind): WorkflowEdgeKind {
  if (sourceKind === "director") {
    return "reference";
  }

  if (sourceKind === "shot" && targetKind === "video") {
    return "continuity";
  }

  if (sourceKind === "video") {
    return "result";
  }

  if (sourceKind === "script" && targetKind === "shot") {
    return "compose";
  }

  if (targetKind === "script") {
    return "reference";
  }

  return "reference";
}

export function describeWorkflowEdgeKind(kind: WorkflowEdgeKind) {
  switch (kind) {
    case "reference":
      return "参考";
    case "continuity":
      return "连续";
    case "compose":
      return "编排";
    case "result":
      return "结果";
  }
}

function buildEdgeNote(sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind, edgeKind: WorkflowEdgeKind) {
  return `${sourceKind} → ${targetKind} / ${describeWorkflowEdgeKind(edgeKind)}`;
}

export function buildEdge(
  sourceNodeId: WorkflowNodeId,
  targetNodeId: WorkflowNodeId,
  kind: WorkflowEdgeKind,
  label: string,
  note: string,
  edgeId?: WorkflowEdgeId
): WorkflowEdge {
  return {
    id: edgeId ?? (createWorkflowId("edge") as WorkflowEdgeId),
    kind,
    source: { nodeId: sourceNodeId, side: "output" },
    target: { nodeId: targetNodeId, side: "input" },
    label,
    note,
  };
}

function createWorkflowId(prefix: "workflow" | "node" | "edge") {
  const stamp = Date.now().toString(36);
  const entropy = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${stamp}_${entropy}`;
}

export function createStableWorkflowId(prefix: "workflow", ...parts: string[]): string;
export function createStableWorkflowId(prefix: "node", ...parts: string[]): WorkflowNodeId;
export function createStableWorkflowId(prefix: "edge", ...parts: string[]): WorkflowEdgeId;
export function createStableWorkflowId(prefix: "workflow" | "node" | "edge", ...parts: string[]) {
  const seed = parts.join("|");
  const hash = createStableHash(`${prefix}|${seed}`);
  return `${prefix}_${hash}`;
}

function createStableHash(value: string) {
  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(36);
}

export function createNodeFromTemplate(
  kind: WorkflowNodeTemplate["kind"],
  position: WorkflowPoint,
  overrides: AddWorkflowNodeOptions = {},
  nodeId?: WorkflowNodeId
): WorkflowNode {
  const template = workflowNodeTemplateMap.get(kind);

  if (!template) {
    throw new Error(`Unknown workflow node kind: ${kind}`);
  }

  return {
    id: nodeId ?? (createWorkflowId("node") as WorkflowNodeId),
    kind,
    title: overrides.title ?? template.label,
    subtitle: overrides.subtitle ?? template.subtitle,
    summary: overrides.summary ?? template.summary,
    detail: overrides.detail ?? template.detail,
    tags: overrides.tags ?? [...template.tags],
    metrics: overrides.metrics ?? template.metrics.map((metric) => ({ ...metric })),
    actions: template.actions.map((action) => ({ ...action })),
    preview: overrides.preview ?? clonePreview(template.preview),
    box: {
      x: position.x,
      y: position.y,
      width: template.box.width,
      height: template.box.height,
    },
    status: overrides.status ?? "default",
    config: overrides.config ?? {},
  };
}

export function createSystemNode(kind: "start" | "end", position: WorkflowPoint, nodeId?: WorkflowNodeId): WorkflowNode {
  return {
    id: nodeId ?? (createWorkflowId("node") as WorkflowNodeId),
    kind,
    title: kind === "start" ? "Start" : "End",
    subtitle: kind === "start" ? "隐藏入口" : "隐藏出口",
    summary: kind === "start" ? "workflow schema 的入口锚点" : "workflow schema 的出口锚点",
    detail: "该节点只存在于 schema 中，不显示在 UI。",
    tags: [kind],
    metrics: [{ label: "visible", value: "false" }],
    actions: [],
    preview: {
      kind: "text",
      text: "hidden anchor",
      caption: "schema only",
    },
    box: {
      x: position.x,
      y: position.y,
      width: 10,
      height: 10,
    },
    status: "default",
    visible: false,
    config: {
      hidden: true,
    },
  };
}

function clonePreview(preview: WorkflowPreview): WorkflowPreview {
  return {
    kind: preview.kind,
    assets: preview.assets ? [...preview.assets] : undefined,
    text: preview.text,
    caption: preview.caption,
    scores: preview.scores ? preview.scores.map((score) => ({ ...score })) : undefined,
  };
}

function isWorkflowNode(value: unknown) {
  return isRecord(value) && typeof value.id === "string" && isWorkflowNodeKind(value.kind) && typeof value.title === "string" &&
    isRecord(value.box) && [value.box.x, value.box.y, value.box.width, value.box.height].every((item) => typeof item === "number") &&
    Array.isArray(value.tags) && Array.isArray(value.metrics) && Array.isArray(value.actions) && isRecord(value.preview) && isRecord(value.config) &&
    (value.content === undefined || isWorkflowNodeContent(value.content)) &&
    (value.directorRoute === undefined || normalizeDirectorRoute(value.directorRoute) !== null) &&
    (value.directorProject === undefined || isDirectorProjectSnapshot(value.directorProject)) &&
    (value.directorExport === undefined || isDirectorVideoExport(value.directorExport));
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

function isWorkflowEdge(value: unknown) {
  return isRecord(value) && typeof value.id === "string" && isWorkflowEdgeKind(value.kind) && isPortRef(value.source) && isPortRef(value.target) && typeof value.label === "string" && typeof value.note === "string";
}

function isWorkflowNodeKind(value: unknown): value is WorkflowNodeKind {
  return typeof value === "string" && ["start", "character", "scene", "director", "shot", "image", "video", "script", "text", "audio", "end"].includes(value);
}

function isWorkflowEdgeKind(value: unknown): value is WorkflowEdgeKind {
  return typeof value === "string" && ["reference", "continuity", "compose", "result"].includes(value);
}

function isPortRef(value: unknown) {
  return isRecord(value) && typeof value.nodeId === "string" && (value.side === "input" || value.side === "output");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRenderableNode(node: WorkflowNode) {
  return node.visible !== false && node.kind !== "start" && node.kind !== "end";
}
