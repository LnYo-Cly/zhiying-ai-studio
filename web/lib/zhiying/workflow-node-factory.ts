import { WORKFLOW_SCHEMA_VERSION, type AddWorkflowNodeOptions, type AppendDirectorVideoExportInput, type AppendDirectorVideoExportResult, type DirectorVideoExport, type WorkflowBox, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type WorkflowEdgeId, type WorkflowNodeTemplate, type WorkflowPoint, type WorkflowPreview } from "./workflow-types";
import { workflowNodeTemplateMap } from "./workflow-templates";
import { createStableWorkflowId, createWorkflowId } from "./workflow-ids";
import { boxesOverlap, buildEdge, connectWorkflowNodes, getWorkflowNode, getWorkflowVisibleNodes, getTextNodeHighWaterMark, getTextNodeTitleHighWaterMark } from "./workflow-graph";

export function createEmptyWorkflow(): WorkflowDocument {
  const now = "2026-07-06T00:00:00.000Z";
  const projectId = createStableWorkflowId("workflow", "empty");
  const startNode = createSystemNode("start", { x: 300, y: 252 }, createStableWorkflowId("node", "empty", "start"));
  const endNode = createSystemNode("end", { x: 1160, y: 252 }, createStableWorkflowId("node", "empty", "end"));

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId,
    title: "未命名工作区",
    prompt: "",
    updatedAt: now,
    nodes: [startNode, endNode],
    edges: [],
    textNodeSequence: 0,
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
    "script",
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
    buildEdge(sceneNode.id, directorNode.id, "reference", "空间预演", "场景底图进入 3D-BOX", createStableWorkflowId("edge", prompt, "scene-director")),
    buildEdge(characterNode.id, directorNode.id, "reference", "角色站位", "角色资产进入 3D-BOX 做站位与姿态", createStableWorkflowId("edge", prompt, "character-director")),
    buildEdge(directorNode.id, shotNode.id, "reference", "构图参考", "3D-BOX 输出参考帧与机位给分镜", createStableWorkflowId("edge", prompt, "director-shot")),
    buildEdge(scriptNode.id, shotNode.id, "compose", "脚本拆镜", "脚本输出到分镜节点", createStableWorkflowId("edge", prompt, "script-shot")),
    buildEdge(shotNode.id, videoNode.id, "continuity", "首尾帧连续", "分镜结果继续推给视频候选", createStableWorkflowId("edge", prompt, "shot-video")),
    buildEdge(videoNode.id, endNode.id, "result", "结果收口", "隐藏结束锚点收口最终结果", createStableWorkflowId("edge", prompt, "video-end")),
  ];

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId,
    title: "未命名工作区",
    prompt,
    updatedAt: now,
    nodes,
    edges,
    textNodeSequence: 0,
  };
}


/**
 * I5 创建错位偏移：候选位与任一可见节点包围盒相交时沿 (+40,+40) 阶梯找空位，
 * 至多 8 步偏移仍撞则回原始位置。菜单落点、双击落点、Agent spawn、复制、素材落点
 * 全部经 addWorkflowNode 收进同一开口，调用方不需要各自再判一次。
 */
export const SPAWN_OFFSET_STEP = 40;
export const SPAWN_OFFSET_MAX_STEPS = 8;

export function resolveSpawnPosition(
  workflow: WorkflowDocument,
  position: WorkflowPoint,
  size: Pick<WorkflowBox, "width" | "height">
): WorkflowPoint {
  const occupied = getWorkflowVisibleNodes(workflow).map((node) => node.box);
  for (let step = 0; step <= SPAWN_OFFSET_MAX_STEPS; step += 1) {
    const candidate = { x: position.x + step * SPAWN_OFFSET_STEP, y: position.y + step * SPAWN_OFFSET_STEP };
    if (!occupied.some((box) => boxesOverlap({ ...candidate, ...size }, box, 0))) return candidate;
  }
  return position;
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

  const resolvedPosition = resolveSpawnPosition(workflow, position, template.box);
  const nodeId = createWorkflowId("node") as WorkflowNodeId;
  const textNodeHighWaterMark = kind === "text" ? getTextNodeHighWaterMark(workflow) : workflow.textNodeSequence;
  const title = options.title ?? (kind === "text" ? `文本节点${textNodeHighWaterMark! + 1}` : undefined);
  const node = createNodeFromTemplate(kind, resolvedPosition, {
    // LibTV §11.8: a new text node with no explicit title is auto-numbered
    // `文本节点N` where N = max(existing text-node numbers) + 1. Explicit
    // titles (presets, duplicates, agent ops) are always preserved, and the
    // scan never reuses a number left behind by a non-max deletion.
    title,
    subtitle: options.subtitle,
    summary: options.summary,
    detail: options.detail,
    tags: options.tags,
    metrics: options.metrics,
    preview: options.preview,
    config: options.config,
    status: options.status,
    content: options.content,
  }, nodeId);

  const nextWorkflow: WorkflowDocument = {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: [...workflow.nodes, node],
    edges: [...workflow.edges],
    ...(kind === "text"
      ? { textNodeSequence: Math.max(textNodeHighWaterMark ?? 0, getTextNodeTitleHighWaterMark(node.title)) }
      : {}),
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
      "3D-BOX 导出的不可变视频结果"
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
      subtitle: "3D-BOX 导出结果",
      summary: "已归档的 3D 运镜参考视频，后续修改 3D-BOX 不会回写此结果。",
      detail: `导出时间：${exportedAt}`,
      metrics: [
        { label: "时长", value: `${Math.round(input.durationMs / 100) / 10}s` },
        { label: "状态", value: "已归档" },
      ],
      preview: { kind: "video", caption: "3D 运镜结果" },
      config: {
        provider: "3D-BOX",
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
    "3D-BOX 导出的不可变视频结果"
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
    ...(overrides.content ? { content: cloneNodeContent(overrides.content) } : {}),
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

function cloneNodeContent<T extends NonNullable<WorkflowNode["content"]>>(content: T): T {
  return structuredClone(content);
}
