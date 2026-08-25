import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, connectWorkflowNodes, createWorkflowId, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 资产准备面板「当场生成」事件（zhiying:script-quick-asset，assets-prepare-view 派发）：
 * 对缺图资产提交图片生成——nodeId 命中 image 节点时直接复用该节点（提交后
 * applyComposerSubmission 写 submissionId，workspace poller 接管水合 url，面板行随
 * workflow 重渲染变绿）；否则在锚点旁 spawn 设定图 image 节点。生成媒体只能落
 * image 内容（applyComposerSubmission/poller 不回写 character/scene content），
 * 故 character/scene 锚点不直接当目标，而是挂子图 + reference 边。
 * 与 canvas-script-spawn 同族模式，单独成文件避开 300 行规模门禁。
 * createOnly 分支（Cast 自动化，script-panel confirmReview 派发）：只建空 character 节点，
 * 不走 composer；marker 回执 nodeId。
 */
type QuickAssetDetail = {
  /** 缺图资产对应的画布节点 id（image/character/scene）；createOnly 路径为 spawn 锚点（script 节点）。 */
  nodeId?: string;
  name: string;
  kind: "character" | "scene" | "style";
  prompt: string;
  /** Cast 自动化：true=只建空 character 节点挂引用（不生成图、零积分）。 */
  createOnly?: boolean;
  /** createOnly 回执键：建完节点回发 done 事件带回 nodeId（同 script-spawn 的 marker 往返）。 */
  marker?: string;
};

/** 设定图画幅按资产类型：角色竖版 / 场景横版 / 风格方图。 */
const RATIO_BY_KIND: Record<QuickAssetDetail["kind"], string> = {
  character: "3:4",
  scene: "16:9",
  style: "1:1",
};

type QuickAssetArgs = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
};

/**
 * Cast 自动化派发：建空 character 节点并等待画布层回执 nodeId（10s 兜底 null）。
 * confirmReview 逐个 await 后把 nodeId 写进镜头 characterRefs，一次 emit 落地。
 */
export function dispatchCastNodeCreate(anchorNodeId: string, name: string): Promise<string | null> {
  return new Promise((resolve) => {
    const marker = `cast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const onDone = (e: Event) => {
      const detail = (e as CustomEvent<{ marker?: string; nodeId?: string }>).detail;
      if (detail?.marker !== marker) return;
      window.removeEventListener("zhiying:script-quick-asset-done", onDone);
      resolve(detail.nodeId ?? null);
    };
    window.addEventListener("zhiying:script-quick-asset-done", onDone);
    window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset", {
      detail: { nodeId: anchorNodeId, name, kind: "character", prompt: "", createOnly: true, marker },
    }));
    setTimeout(() => { window.removeEventListener("zhiying:script-quick-asset-done", onDone); resolve(null); }, 10_000);
  });
}

export function attachQuickAssetListener(args: QuickAssetArgs) {
  const onQuickAsset = async (event: Event) => {
    const detail = (event as CustomEvent<QuickAssetDetail>).detail;
    if (!detail?.name || (!detail.prompt && !detail.createOnly)) return;
    // Cast 自动化（createOnly）：只建空 character 节点（不生成图、零积分），marker 回执 nodeId。
    if (detail.createOnly) {
      const nodeId = createWorkflowId("node") as WorkflowNodeId;
      args.setWorkflow((current) => {
        const target = detail.nodeId ? current.nodes.find((node) => node.id === detail.nodeId) : undefined;
        // 角色资产列在锚点（脚本节点）左侧，纵向按已有 character 数错开（seed 布局同族）
        const index = current.nodes.filter((node) => node.kind === "character").length;
        const inserted = addWorkflowNode(current, "character", target
          ? { x: target.box.x - 280, y: target.box.y + index * 320 }
          : { x: 448, y: 440 }, { title: detail.name });
        if (!inserted.nodeId) return current;
        // addWorkflowNode 不支持注入 id：追加后覆写为预生成 id（不依赖 updater 执行时机）
        const renamed = inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, id: nodeId } : node);
        return { ...inserted.workflow, nodes: renamed };
      });
      if (detail.marker) {
        window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset-done", { detail: { marker: detail.marker, nodeId } }));
      }
      return;
    }
    const anchor = detail.nodeId ? args.workflow.nodes.find((node) => node.id === detail.nodeId) : undefined;
    // 复用路径：锚点是 image 节点 → 置 generating + 覆盖 prompt，提交回写同节点。
    if (anchor?.kind === "image") {
      const nodeId = anchor.id;
      args.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id !== nodeId) return node;
          const existing = node.content?.kind === "image" ? node.content : {};
          return { ...node, status: "generating" as const, content: { ...existing, kind: "image" as const, prompt: detail.prompt } };
        }),
      }));
      await submitQuickAsset(args, detail, nodeId);
      return;
    }
    // spawn 路径：nodeId 空 / 锚点不存在 / 锚点是 character|scene（收不了生成媒体）。
    // nodeId 块外预生成（quote/submit 需同步持有），图变更走函数式更新防并发覆盖。
    const nodeId = createWorkflowId("node") as WorkflowNodeId;
    args.setWorkflow((current) => {
      const target = detail.nodeId ? current.nodes.find((node) => node.id === detail.nodeId) : undefined;
      const inserted = addWorkflowNode(current, "image", target
        ? { x: target.box.x + target.box.width + 96, y: target.box.y }
        : { x: 448, y: 440 }, {
        title: detail.name,
        status: "generating",
        content: { kind: "image", prompt: detail.prompt },
      });
      if (!inserted.nodeId) return current;
      // addWorkflowNode 不支持注入 id：追加后覆写为预生成 id（不依赖 updater 执行时机）
      const renamed = inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, id: nodeId } : node);
      const next = { ...inserted.workflow, nodes: renamed };
      // character/scene 锚点：设定图 → 锚点 reference 边（画布上可见归属关系）
      return target && target.kind !== "image"
        ? connectWorkflowNodes(next, nodeId, target.id, "reference").workflow
        : next;
    });
    await submitQuickAsset(args, detail, nodeId);
  };
  window.addEventListener("zhiying:script-quick-asset", onQuickAsset);
  return () => window.removeEventListener("zhiying:script-quick-asset", onQuickAsset);
}

async function submitQuickAsset(args: QuickAssetArgs, detail: QuickAssetDetail, nodeId: WorkflowNodeId) {
  try {
    let modelId: string | undefined;
    try {
      const models = await listComposerModels("image");
      modelId = models.find((model) => model.enabled)?.id;
    } catch { /* 沿用后端默认路由 */ }
    const draft: ComposerDraft = {
      schemaVersion: "1",
      projectId: args.workflow.projectId || "local-canvas",
      nodeId,
      nodeKind: "image",
      modality: "image",
      operation: "generate",
      prompt: detail.prompt,
      references: [],
      modelId,
      parameters: {
        image: { ratio: RATIO_BY_KIND[detail.kind] ?? "1:1", resolution: "1k", count: 1 },
        autoValidateAssets: true,
        autoLinkReferences: true,
      },
      clientRequestId: `qa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    };
    const quote = await quoteComposer(draft);
    const result = await submitComposer(quote.quoteId, draft);
    // 成功不弹 toast：节点亮生成态、面板行随 workflow 变绿即是反馈。
    args.applyComposerSubmission(nodeId, result, draft.prompt ?? "");
  } catch (error) {
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, status: "error" as const } : node),
    }));
    args.setBanner(`资产生成提交失败（${detail.name}）：` + (error instanceof Error ? error.message : "请重试"));
  }
}

/** 候选「存为参考」：克隆候选节点为独立 image 参考图（@ 引用候选自动可见；独立节点不连边——连 result 会污染候选回查）。 */
export function attachSaveReferenceListener(args: { workflow: WorkflowDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; setBanner: (message: string) => void }) {
  const onSave = (event: Event) => {
    const detail = (event as CustomEvent<{ sourceNodeId: string; title?: string }>).detail;
    if (!detail?.sourceNodeId) return;
    const source = args.workflow.nodes.find((node) => node.id === detail.sourceNodeId);
    const content = source?.content;
    if (!source || content?.kind !== "image" || !(content.url || content.assetIds?.length)) {
      args.setBanner("该候选没有可保存的图片。");
      return;
    }
    const near = { x: source.box.x + source.box.width + 60, y: source.box.y };
    const inserted = addWorkflowNode(args.workflow, "image", near, {
      title: detail.title?.trim() || `${source.title} 参考`,
      status: "success",
      content: { ...content },
    });
    if (inserted.nodeId) args.setBanner(`已存为画布参考：${detail.title?.trim() || source.title}`);
  };
  window.addEventListener("zhiying:canvas-save-reference", onSave);
  return () => window.removeEventListener("zhiying:canvas-save-reference", onSave);
}
