/**
 * B1-b opening draft: homepage launch → editable seed graph + worldbook (rule/template, no LLM).
 */

import {
  formatLaunchBanner,
  stampLaunchParamsOnWorkflow,
  type CanvasLaunchParams,
} from "./launch-params";
import {
  WORKFLOW_SCHEMA_VERSION,
  buildEdge,
  createNodeFromTemplate,
  createStableWorkflowId,
  createSystemNode,
  type WorkflowDocument,
  type WorkflowNode,
} from "./workflow-model";
import {
  createWorldbookFromPrompt,
  type WorldbookDocument,
} from "./worldbook-model";

export type OpeningDraft = {
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  agentNote: string;
};

/** Requires launch.hasPrompt. Blank canvas stays createEmptyWorkflow at the call site. */
export function buildOpeningDraft(launch: CanvasLaunchParams): OpeningDraft {
  if (!launch.hasPrompt) {
    throw new Error("buildOpeningDraft requires a non-empty prompt; use createEmptyWorkflow for blank canvas");
  }

  const workflow = stampLaunchParamsOnWorkflow(buildOpeningWorkflow(launch), launch);
  const worldbook = createWorldbookFromPrompt(launch.prompt, workflow.projectId, {
    ratio: launch.ratio,
    model: launch.model,
  });

  return {
    workflow,
    worldbook,
    agentNote: formatOpeningAgentNote(launch),
  };
}

export function formatOpeningAgentNote(launch: CanvasLaunchParams): string {
  const banner = formatLaunchBanner(launch);
  const base = banner ? `已从首页落下可编辑初稿（${banner.replace(/^启动参数 · /, "")}）` : "已从首页落下可编辑初稿";
  return `${base}：世界书 + 角色/场景/分镜/首尾帧/视频已自动铺好，可直接改节点或撤销。`;
}

function buildOpeningWorkflow(launch: CanvasLaunchParams): WorkflowDocument {
  const prompt = launch.prompt;
  const seed = `opening|${prompt}|${launch.model}|${launch.ratio}|${launch.duration}|${launch.projectId ?? ""}`;
  const now = "2026-07-26T00:00:00.000Z";
  const projectId = launch.projectId ?? createStableWorkflowId("workflow", seed);
  const title = deriveShortTitle(prompt);

  const startNode = createSystemNode("start", { x: 280, y: 280 }, createStableWorkflowId("node", seed, "start"));
  const characterNode = createNodeFromTemplate(
    "character",
    { x: 460, y: 72 },
    {
      title: "角色 · 主角",
      summary: clip(`从开场提示锁定主角形象：${prompt}`, 48),
      detail: `开场自动角色锚点。提示词：${prompt}`,
      tags: ["主角", "开场", "一致性"],
      config: {
        role: "lead",
        referenceSet: ["three-view", "expression", "costume"],
        sourcePrompt: prompt,
      },
    },
    createStableWorkflowId("node", seed, "character"),
  );
  const sceneNode = createNodeFromTemplate(
    "scene",
    { x: 450, y: 300 },
    {
      title: "场景 · 主场景",
      summary: clip(`从开场提示锁定主场景：${prompt}`, 48),
      detail: `开场自动场景锚点。提示词：${prompt}`,
      tags: ["主场景", "开场"],
      config: {
        location: "primary",
        sourcePrompt: prompt,
      },
    },
    createStableWorkflowId("node", seed, "scene"),
  );
  const scriptNode = createNodeFromTemplate(
    "script",
    { x: 720, y: 250 },
    {
      title: "剧本 · 开场",
      summary: "把角色、场景和首尾帧收束成可执行脚本。",
      detail: prompt,
      preview: { kind: "text", text: prompt, caption: "开场提示词" },
      config: {
        prompt,
        modelPreference: launch.model,
        ratio: launch.ratio,
      },
    },
    createStableWorkflowId("node", seed, "script"),
  );
  const firstFrameNode = createNodeFromTemplate(
    "image",
    { x: 980, y: 60 },
    {
      title: "首帧",
      subtitle: "分镜起始画面",
      summary: "开场自动落下的首帧参考位，可替换或重生成。",
      detail: `首帧角色：承接「${clip(prompt, 36)}」的起始构图。`,
      tags: ["首帧", "开场"],
      config: {
        frameRole: "first",
        referenceType: "first-frame",
        sourcePrompt: prompt,
      },
    },
    createStableWorkflowId("node", seed, "image-first"),
  );
  const lastFrameNode = createNodeFromTemplate(
    "image",
    { x: 980, y: 460 },
    {
      title: "尾帧",
      subtitle: "分镜结束画面",
      summary: "开场自动落下的尾帧参考位，可替换或重生成。",
      detail: `尾帧角色：承接「${clip(prompt, 36)}」的收束构图。`,
      tags: ["尾帧", "开场"],
      config: {
        frameRole: "last",
        referenceType: "last-frame",
        sourcePrompt: prompt,
      },
    },
    createStableWorkflowId("node", seed, "image-last"),
  );
  const shotNode = createNodeFromTemplate(
    "script",
    { x: 1000, y: 250 },
    {
      title: "分镜 · Shot 01",
      summary: "开场分镜已拆好，首尾帧与视频候选已挂上。",
      detail: prompt,
      preview: { kind: "text", text: prompt, caption: "Shot 01 · 开场" },
      tags: ["首帧", "尾帧", "开场"],
      config: {
        prompt,
        modelPreference: launch.model,
        ratio: launch.ratio,
        shotIndex: 1,
      },
    },
    createStableWorkflowId("node", seed, "shot"),
  );
  const videoNode = createNodeFromTemplate(
    "video",
    { x: 1280, y: 250 },
    {
      title: "视频候选",
      summary: "等待首尾帧与分镜确认后生成。",
      detail: `模型偏好：${launch.model} · 画幅 ${launch.ratio}`,
      config: {
        provider: "Chatfire",
        candidateCount: 3,
        modelPreference: launch.model,
        ratio: launch.ratio,
      },
    },
    createStableWorkflowId("node", seed, "video"),
  );
  const endNode = createSystemNode("end", { x: 1500, y: 280 }, createStableWorkflowId("node", seed, "end"));

  const nodes: WorkflowNode[] = [
    startNode,
    characterNode,
    sceneNode,
    scriptNode,
    firstFrameNode,
    shotNode,
    lastFrameNode,
    videoNode,
    endNode,
  ];

  const edges = [
    buildEdge(startNode.id, scriptNode.id, "compose", "入口", "隐藏入口只存在于 workflow schema", createStableWorkflowId("edge", seed, "start-script")),
    buildEdge(characterNode.id, scriptNode.id, "reference", "角色参考", "角色资产收口到脚本上下文", createStableWorkflowId("edge", seed, "character-script")),
    buildEdge(sceneNode.id, scriptNode.id, "reference", "场景参考", "场景规则注入脚本", createStableWorkflowId("edge", seed, "scene-script")),
    buildEdge(scriptNode.id, shotNode.id, "compose", "脚本拆镜", "脚本输出到分镜节点", createStableWorkflowId("edge", seed, "script-shot")),
    buildEdge(characterNode.id, shotNode.id, "reference", "角色入镜", "主角锚定到分镜", createStableWorkflowId("edge", seed, "character-shot")),
    buildEdge(sceneNode.id, shotNode.id, "reference", "场景入镜", "主场景锚定到分镜", createStableWorkflowId("edge", seed, "scene-shot")),
    buildEdge(firstFrameNode.id, shotNode.id, "reference", "首帧", "首帧参考挂到分镜", createStableWorkflowId("edge", seed, "first-shot")),
    buildEdge(lastFrameNode.id, shotNode.id, "reference", "尾帧", "尾帧参考挂到分镜", createStableWorkflowId("edge", seed, "last-shot")),
    buildEdge(firstFrameNode.id, videoNode.id, "reference", "首帧驱动", "视频以首帧为起点", createStableWorkflowId("edge", seed, "first-video")),
    buildEdge(lastFrameNode.id, videoNode.id, "reference", "尾帧驱动", "视频以尾帧为终点", createStableWorkflowId("edge", seed, "last-video")),
    buildEdge(shotNode.id, videoNode.id, "continuity", "分镜→视频", "分镜结果推给视频候选", createStableWorkflowId("edge", seed, "shot-video")),
    buildEdge(videoNode.id, endNode.id, "result", "结果收口", "隐藏结束锚点收口最终结果", createStableWorkflowId("edge", seed, "video-end")),
  ];

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId,
    title,
    prompt,
    updatedAt: now,
    nodes,
    edges,
  };
}

function deriveShortTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/gu, " ").trim();
  if (cleaned.length <= 16) return cleaned || "开场项目";
  return `${cleaned.slice(0, 16)}…`;
}

function clip(value: string, max: number): string {
  const cleaned = value.replace(/\s+/gu, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, Math.max(0, max - 1))}…`;
}
