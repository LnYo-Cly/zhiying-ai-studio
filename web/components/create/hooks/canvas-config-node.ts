import type { Dispatch, SetStateAction } from "react";
import { quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerModality, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, remapComposerReferenceSlots } from "@/components/canvas/composer-reference-utils";
import { CONFIG_NODE_GENERATE_EVENT, CONFIG_NODE_UPDATE_EVENT } from "../canvas/config-node-body";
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

function buildConfigDraft(node: WorkflowNode, resultNodeId: WorkflowNodeId, workflow: WorkflowDocument, projectId: string): ComposerDraft {
  const modality = modalityOf(node);
  const references = remapComposerReferenceSlots(
    getIncomingComposerReferences(node, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item]))),
    modality,
  );
  const prompt = typeof node.config?.prompt === "string" ? node.config.prompt.trim() : "";
  const modelId = typeof node.config?.modelId === "string" && node.config.modelId ? node.config.modelId : undefined;
  return {
    schemaVersion: "1",
    projectId,
    nodeId: resultNodeId,
    nodeKind: modality,
    modality,
    operation: "generate",
    prompt: prompt || undefined,
    references,
    modelId,
    parameters: {
      image: modality === "image"
        ? { ratio: "16:9", resolution: "1k", count: configNumber(node, "imageCount", 1) }
        : undefined,
      video: modality === "video"
        ? { ratio: "16:9", quality: "720p", durationSeconds: configNumber(node, "videoDuration", 5), generateAudio: true, count: 1 }
        : undefined,
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `config_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
}

/** 右侧派生结果节点：kind=modality、result 边回 config、metadata 记账（D3）。 */
function spawnConfigResultNode(args: Args, node: WorkflowNode, modality: ComposerModality): WorkflowNodeId | null {
  const references = getIncomingComposerReferences(node, args.workflow.edges, new Map(args.workflow.nodes.map((item) => [item.id, item])));
  const inserted = addWorkflowNode(args.workflow, modality, getSpawnPosition(modality, node, args.workflow), {
    status: "generating",
    config: {
      derivedFrom: node.id,
      referenceNodeIds: references.map((reference) => reference.sourceNodeId),
    },
  });
  if (!inserted.nodeId) return null;
  const wired = connectWorkflowNodes(inserted.workflow, node.id, inserted.nodeId, "result");
  args.setWorkflow(wired.edgeId ? wired.workflow : inserted.workflow);
  return inserted.nodeId;
}

export function attachConfigNodeListeners(args: Args) {
  const onUpdate = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; patch?: Record<string, string | number> }>).detail;
    if (!detail?.nodeId || !detail.patch) return;
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === detail.nodeId
        ? { ...node, config: { ...node.config, ...detail.patch } } as WorkflowNode
        : node),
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

  window.addEventListener(CONFIG_NODE_UPDATE_EVENT, onUpdate);
  window.addEventListener(CONFIG_NODE_GENERATE_EVENT, onGenerate);
  return () => {
    window.removeEventListener(CONFIG_NODE_UPDATE_EVENT, onUpdate);
    window.removeEventListener(CONFIG_NODE_GENERATE_EVENT, onGenerate);
  };
}
