import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, createWorkflowId, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";

/**
 * 多视角扩展（P-backlog，可灵同款）：character 节点一键生成三视图
 * （正面/侧面/背面）——以首张参考图为源、profile 描述注入 prompt，
 * spawn 3 个 image 节点（reference 边回角色）+ composer 提交，
 * poller 自动接管轮询。产物成为角色的多视角参考资产（一致性增强）。
 */

const VIEWS = [
  { key: "front", label: "正面", promptFragment: "角色设定图·正面全身视图（front view），面部细节清晰" },
  { key: "side", label: "侧面", promptFragment: "角色设定图·侧面全身视图（side profile），身形轮廓清晰" },
  { key: "back", label: "背面", promptFragment: "角色设定图·背面全身视图（back view），发型与服饰背面清晰" },
] as const;

type MultiviewDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (value: string) => void;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: import("@/lib/zhiying/studio-agent/types").ComposerSubmission, prompt: string) => void;
};

interface CharacterProfileShape {
  name?: string;
  appearance?: string;
  referenceImages?: string[];
}

export function attachCharacterMultiviewListener(args: MultiviewDeps): () => void {
  const { workflow, setBanner } = args;
  const onMultiview = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string }>).detail;
    const source = detail?.nodeId ? workflow.nodes.find((node) => node.id === detail.nodeId) : undefined;
    const profile = source?.content?.kind === "character" ? (source.content as unknown as { profile?: CharacterProfileShape }).profile : undefined;
    const referenceUrl = profile?.referenceImages?.[0];
    if (!source || !profile || !referenceUrl) {
      setBanner("该角色还没有参考图，先上传一张参考图再生成三视图。");
      return;
    }
    const name = profile.name || source.title || "角色";
    setBanner(`正在生成 ${name} 的三视图（正面/侧面/背面）…`);
    void (async () => {
      try {
        let modelId: string | undefined;
        try {
          const models = await listComposerModels("image");
          modelId = models.find((model) => model.enabled)?.id;
        } catch { /* 后端默认路由 */ }
        for (const view of VIEWS) {
          const nodeId = createWorkflowId("node") as WorkflowNodeId;
          const prompt = `${name}，${profile.appearance ?? ""}。${view.promptFragment}。角色三视图设定稿，白底，全身。`.replace(/，+/g, "，").trim();
          args.setWorkflow((current) => {
            const target = current.nodes.find((node) => node.id === source.id);
            if (!target) return current;
            const inserted = addWorkflowNode(current, "image", {
              x: target.box.x + VIEWS.findIndex((v) => v.key === view.key) * 300 - 300,
              y: target.box.y + target.box.height + 80,
            }, {
              title: `${name} · ${view.label}视图`,
              status: "generating",
              content: { kind: "image", prompt },
            });
            if (!inserted.nodeId) return current;
            const renamed = inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, id: nodeId } : node);
            const wired = connectWorkflowNodes({ ...inserted.workflow, nodes: renamed }, source.id, nodeId, "reference");
            return wired.edgeId ? wired.workflow : wired.workflow;
          });
          const draft = {
            schemaVersion: "1" as const,
            projectId: workflow.projectId || "local-canvas",
            nodeId, nodeKind: "image" as const, modality: "image" as const, operation: "generate" as const,
            prompt, references: [],
            modelId,
            parameters: { image: { ratio: "3:4", resolution: "1k", count: 1, sourceAssetIds: [referenceUrl] }, autoValidateAssets: true, autoLinkReferences: true },
            clientRequestId: `multiview_${source.id}_${view.key}_${Date.now()}`,
          };
          try {
            const quote = await quoteComposer(draft);
            const result = await submitComposer(quote.quoteId, draft);
            args.applyComposerSubmission(nodeId, result, prompt);
          } catch (error) {
            args.setWorkflow((current) => ({
              ...current,
              nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, status: "error" } : node),
            }));
            setBanner(`三视图·${view.label}生成提交失败：${error instanceof Error ? error.message : "未知错误"}`);
          }
        }
        setBanner(`${name} 的三视图已提交生成（3 张），完成后会自动更新到画布。`);
      } catch (error) {
        setBanner(error instanceof Error ? `三视图生成失败：${error.message}` : "三视图生成失败。");
      }
    })();
  };
  window.addEventListener("zhiying:character-multiview", onMultiview as EventListener);
  return () => window.removeEventListener("zhiying:character-multiview", onMultiview as EventListener);
}
