import type { Dispatch, SetStateAction } from "react";
import { quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerModality, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  removeWorkflowNode,
  type NodeContent,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, remapComposerReferenceSlots, withMaterialSummary } from "@/components/canvas/composer-reference-utils";
import { applyResultLayout } from "./canvas-result-derivation";
import { CONFIG_NODE_GENERATE_EVENT, CONFIG_NODE_MIGRATE_EVENT, CONFIG_NODE_UPDATE_EVENT } from "../canvas/config-node-body";
import { getSpawnPosition } from "../canvas/canvas-utils";

/**
 * 生成配置节点（D1/D2）：卡面生成器的两条 window 事件。
 * - config-node-update：卡内控件写回 node.config（扁平 Record，单一事实源）。
 * - config-generate：右侧派生结果节点（kind=modality）+ result 边 + headless
 *   quote→submit→applyComposerSubmission——与打组运行同一条提交链路，
 *   结果节点带上 submissionId 后由 workspace 轮询器接管后续状态。
 */

type ApplySubmission = (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId"> }) => void;

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
  pushCanvasSnapshot: (label?: string) => void;
  applyComposerSubmission: ApplySubmission;
};

const MODALITIES = new Set<ComposerModality>(["text", "image", "video", "audio"]);

function modalityOf(node: WorkflowNode): ComposerModality {
  const mode = node.config?.mode;
  return MODALITIES.has(mode as ComposerModality) ? mode as ComposerModality : "image";
}

function configNumber(node: WorkflowNode, key: string, fallback: number): number {
  const value = Number(node.config?.[key]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function configString(node: WorkflowNode, key: string, fallback: string): string {
  const value = node.config?.[key];
  return typeof value === "string" && value ? value : fallback;
}

function configOptionalNumber(node: WorkflowNode, key: string): number | undefined {
  const value = Number(node.config?.[key]);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function configBoolean(node: WorkflowNode, key: string, fallback: boolean): boolean {
  const value = node.config?.[key];
  return typeof value === "boolean" ? value : fallback;
}

function buildConfigDraft(node: WorkflowNode, resultNodeId: WorkflowNodeId, workflow: WorkflowDocument, projectId: string): ComposerDraft {
  const modality = modalityOf(node);
  const references = remapComposerReferenceSlots(
    getIncomingComposerReferences(node, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item]))),
    modality,
  );
  const prompt = typeof node.config?.prompt === "string" ? node.config.prompt.trim() : "";
  const modelId = typeof node.config?.modelId === "string" && node.config.modelId ? node.config.modelId : undefined;
  const generationType = typeof node.config?.generationType === "string" ? node.config.generationType : undefined;
  return {
    schemaVersion: "1",
    projectId,
    nodeId: resultNodeId,
    nodeKind: modality,
    modality,
    operation: "generate",
    // G9：入边素材摘要前置一行（类型+标题），显式 @ 引用仍在 references 中。
    prompt: withMaterialSummary(prompt, references),
    references,
    modelId,
    parameters: {
      generationType: modality === "video" ? generationType : undefined,
      image: modality === "image"
        ? {
            ratio: configString(node, "imageRatio", "16:9"),
            resolution: configString(node, "imageResolution", "1k") as "1k" | "2k" | "4k",
            count: configNumber(node, "imageCount", 1),
            referenceStrength: configOptionalNumber(node, "referenceStrength"),
          }
        : undefined,
      video: modality === "video"
        ? {
            ratio: configString(node, "videoRatio", "16:9"),
            quality: configString(node, "videoQuality", "720p"),
            durationSeconds: configNumber(node, "videoDuration", 5),
            generateAudio: configBoolean(node, "generateAudio", true),
            count: configNumber(node, "videoCount", 1),
          }
        : undefined,
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `config_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
}

/** 右侧派生结果节点：kind=modality、输入边继承 + result 边回 config、metadata 记账（D3/G2）。 */
function spawnConfigResultNode(args: Args, node: WorkflowNode, modality: ComposerModality): WorkflowNodeId | null {
  const references = getIncomingComposerReferences(node, args.workflow.edges, new Map(args.workflow.nodes.map((item) => [item.id, item])));
  const inserted = addWorkflowNode(args.workflow, modality, getSpawnPosition(modality, node, args.workflow), {
    status: "generating",
    config: {
      derivedFrom: node.id,
      generateOnce: true,
      referenceNodeIds: references.map((reference) => reference.sourceNodeId),
    },
  });
  if (!inserted.nodeId) return null;
  let next = inserted.workflow;
  for (const edge of args.workflow.edges) {
    if (edge.target.nodeId === node.id && edge.kind !== "result") {
      next = connectWorkflowNodes(next, edge.source.nodeId, inserted.nodeId, edge.kind).workflow;
    }
  }
  const wired = connectWorkflowNodes(next, node.id, inserted.nodeId, "result");
  next = wired.edgeId ? wired.workflow : next;
  args.setWorkflow(applyResultLayout(next, node));
  return inserted.nodeId;
}

/**
 * 存量 config 节点迁移（dec_1DE650D7/CH2）：转为同模态普通节点——
 * 复制 config + seed content.prompt（Composer 读 content 而非 config），
 * 入边/出边按原 kind 重接到新节点，旧 config 节点移除。
 */
function migrateConfigNode(args: Args, nodeId: WorkflowNodeId): void {
  const node = args.workflow.nodes.find((item) => item.id === nodeId);
  if (!node || node.kind !== "config") return;
  const modality = modalityOf(node);
  const prompt = typeof node.config?.prompt === "string" ? node.config.prompt : "";
  const config = { ...(node.config ?? {}) };
  delete config.mode;
  const content: NodeContent = modality === "text"
    ? { kind: "text", body: "", prompt }
    : modality === "audio"
      ? { kind: "audio", text: prompt }
      : ({ kind: modality, prompt } as NodeContent);
  const inbound = args.workflow.edges.filter((edge) => edge.target.nodeId === node.id);
  const outbound = args.workflow.edges.filter((edge) => edge.source.nodeId === node.id);
  let next = removeWorkflowNode(args.workflow, node.id);
  const inserted = addWorkflowNode(next, modality, { x: node.box.x, y: node.box.y }, {
    title: node.title,
    config,
    content,
  });
  if (!inserted.nodeId) return;
  next = inserted.workflow;
  for (const edge of inbound) {
    next = connectWorkflowNodes(next, edge.source.nodeId, inserted.nodeId, edge.kind).workflow;
  }
  for (const edge of outbound) {
    next = connectWorkflowNodes(next, inserted.nodeId, edge.target.nodeId, edge.kind).workflow;
  }
  args.pushCanvasSnapshot("配置节点转普通节点");
  args.setWorkflow(next);
  args.setSelectedNodeId(inserted.nodeId);
  args.setBanner("已转为普通节点：配置与连线已迁移。");
}

export function attachConfigNodeListeners(args: Args) {
  const onUpdate = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; patch?: Record<string, string | number | boolean | undefined> }>).detail;
    if (!detail?.nodeId || !detail.patch) return;
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        if (node.id !== detail.nodeId) return node;
        const config = { ...node.config };
        // undefined = 清键（参数重置，如 referenceStrength 回落渠道默认）
        for (const [key, value] of Object.entries(detail.patch!)) {
          if (value === undefined) delete config[key]; else config[key] = value;
        }
        return { ...node, config } as WorkflowNode;
      }),
    }));
  };

  const onGenerate = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; done?: () => void }>).detail;
    const done = () => detail?.done?.();
    const nodeId = detail?.nodeId as WorkflowNodeId | undefined;
    const node = nodeId ? args.workflow.nodes.find((item) => item.id === nodeId) : undefined;
    if (!node || node.kind !== "config") { done(); return; }
    const modality = modalityOf(node);
    const prompt = typeof node.config?.prompt === "string" ? node.config.prompt.trim() : "";
    args.pushCanvasSnapshot("生成配置派生");
    const resultNodeId = spawnConfigResultNode(args, node, modality);
    if (!resultNodeId) { args.setBanner("派生结果节点失败。"); done(); return; }
    args.setSelectedNodeId(resultNodeId);
    const draft = buildConfigDraft(node, resultNodeId, args.workflow, args.workflow.projectId || "local-canvas");
    void (async () => {
      try {
        const quote = await quoteComposer(draft);
        const result = await submitComposer(quote.quoteId, draft);
        args.applyComposerSubmission(resultNodeId, result, prompt, { draft });
      } catch (error) {
        args.applyComposerSubmission(resultNodeId, {
          submissionId: "",
          status: "failed",
          modality,
          reservedCredits: 0,
          error: { code: "submission_submit_failed", message: error instanceof Error ? error.message : "提交失败" },
        }, prompt, { draft });
      } finally {
        done();
      }
    })();
  };

  const onMigrate = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string }>).detail;
    if (!detail?.nodeId) return;
    migrateConfigNode(args, detail.nodeId as WorkflowNodeId);
  };

  window.addEventListener(CONFIG_NODE_UPDATE_EVENT, onUpdate);
  window.addEventListener(CONFIG_NODE_GENERATE_EVENT, onGenerate);
  window.addEventListener(CONFIG_NODE_MIGRATE_EVENT, onMigrate);
  return () => {
    window.removeEventListener(CONFIG_NODE_UPDATE_EVENT, onUpdate);
    window.removeEventListener(CONFIG_NODE_GENERATE_EVENT, onGenerate);
    window.removeEventListener(CONFIG_NODE_MIGRATE_EVENT, onMigrate);
  };
}
