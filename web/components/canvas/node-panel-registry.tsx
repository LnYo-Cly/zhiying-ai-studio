"use client";

import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getWorkflowNode, isRenderableNode } from "@/lib/zhiying/workflow-model";
import { isRetiredNodeKind } from "@/lib/zhiying/workflow-types";
import { nodeKindMeta } from "@/components/create/canvas/canvas-types";
import { dispatchScriptSpawn } from "@/components/create/hooks/canvas-script-spawn";
import { workflowAssetIdOfNode, workflowShotMedia } from "@/components/canvas/script/film-tab-rows";
import type { ShotQueueControls } from "@/components/create/hooks/use-shot-queue";
import { ScriptPanel } from "@/components/canvas/script/script-panel";
import { TextPanel } from "@/components/canvas/panels/text-panel";
import { ImagePanel } from "@/components/canvas/panels/image-panel";
import { VideoPanel } from "@/components/canvas/panels/video-panel";
import { AudioPanel } from "@/components/canvas/panels/audio-panel";
import { CharacterPanel } from "@/components/canvas/panels/character-panel";
import { ScenePanel } from "@/components/canvas/panels/scene-panel";
import { RoutePanel } from "@/components/canvas/panels/route-panel";
import { NodePlaceholderPanel } from "@/components/canvas/panels/node-placeholder-panel";
import { ConfigNodeLeaf } from "@/components/create/canvas/nodes/skill-config/config-node-leaf";
import type { MentionItem } from "@/components/canvas/mention-input";
import type { Route } from "@/lib/zhiying/route-editor";
import { collectHardConstraints, type WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import type { ScriptAgentBridge } from "@/lib/zhiying/script-doc";

/** kind → 面板 的唯一注册表：节点详情抽屉与「点击节点弹窗」共用同一份分派，
 *  避免两处各写一遍 switch 后漂移。 */
export type NodePanelContext = {
  workflow: WorkflowDocument;
  /** 分镜批量队列（workspace 层挂载）。 */
  shotQueue?: ShotQueueControls;
  /** 世界书（G8：style/tone 注入 script 生成的风格段与拆镜上下文）。 */
  worldbook?: WorldbookDocument;
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  mentionItems: MentionItem[];
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void;
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void;
  /** 成片 Tab「剪辑」入口：跳工作区剪辑页签。 */
  onOpenEditor?: () => void;
  /** script 节点详情 →「设定」tab 的 Agent 就地确认桥。 */
  agentBridge?: ScriptAgentBridge;
};

/** 契约分派表（canvas-agent-workspace.md §点击 dialog 分发表）：单击打开面板弹窗的
 *  kind。逐行对齐影策 project.tsx:1138 handleSelectedNodeClick：
 *
 *  - batch-table / skill 在影策【不弹窗】——batch-table 卡上就是编辑器（默认卡
 *    1280×560，且 project.tsx:2905 渲染条件显式排除它）；skill 卡上已呈现完整只读
 *    快照，影策走共用提示词面板是因其 Skill 是可生成节点，我们的不是。
 *  - art-critique 在影策走自己的编辑器（artCritiqueNodeId），不走提示词弹窗；我们
 *    视觉链路未接入，故无弹窗。
 *  - drawing/frame/director/panorama/退役 kind 各有既定行为，不在内。
 *
 *  - script 在影策不弹窗（编辑器在卡上）：我方卡上编辑器 v1 落地后同样不弹窗，
 *    单击只选中；完整 ScriptPanel 退为详情抽屉（双击卡 / 卡上「完整编辑」键）。 */
const PANEL_DIALOG_KINDS = new Set<string>([
  "character", "scene", "config",
]);

export function isPanelDialogKind(kind: string | null | undefined): boolean {
  return kind ? PANEL_DIALOG_KINDS.has(kind) : false;
}

/** 卡上叶子契约要求 onTryAction，但 ConfigNodeLeaf 不消费它（写回只走
 *  dispatchConfigNodeSubmission）——弹窗宿主如实用空实现满足契约。 */
const noopTryAction = () => undefined;

/** @ 引用候选：画布上可渲染的其它节点（抽屉与点击弹窗共用同一份）。 */
export function buildNodePanelMentionItems(workflow: WorkflowDocument, nodeId: WorkflowNodeId): MentionItem[] {
  return workflow.nodes
    .filter((n) => isRenderableNode(n) && n.id !== nodeId)
    .map((n) => ({
      id: n.id,
      label: n.title,
      kind: n.kind,
      thumbnail: n.content?.kind === "image" ? (n.content.url ?? n.content.base64) : undefined,
    }));
}

/** script 面板生成 spawn 接线：dispatchScriptSpawn 事件往返（批量队列共用）。 */
function makeScriptSpawn(scriptNodeId: WorkflowNodeId) {
  return async (input: Parameters<typeof dispatchScriptSpawn>[1] & { prompt: string }) =>
    (await dispatchScriptSpawn(scriptNodeId, input)).nodeId;
}

/** 各导演台节点截图（config.referenceFrames 与 preview.assets 对位）→ 构图参考候选。 */
function directorCaptureOptions(workflow: WorkflowDocument): { directorNodeId: string; directorTitle: string; fileName: string; url: string }[] {
  return workflow.nodes
    .filter((n) => n.kind === "director")
    .flatMap((n) => {
      const files = Array.isArray(n.config?.referenceFrames) ? n.config.referenceFrames as string[] : [];
      const assets = n.preview?.assets ?? [];
      return files.flatMap((fileName, i) => assets[i] ? [{ directorNodeId: n.id as string, directorTitle: n.title, fileName, url: assets[i] }] : []);
    });
}

/** 风格/地点引用候选：画布 image（有 content）与 scene 节点。 */
function referenceOptions(workflow: WorkflowDocument): { id: string; label: string; url?: string; prompt?: string }[] {
  return workflow.nodes
    .filter((n) => n.kind === "scene" || (n.kind === "image" && n.content?.kind === "image"))
    .map((n) => ({
      id: n.id,
      label: n.title,
      url: n.content?.kind === "image" ? n.content.url : undefined,
      prompt: n.content?.kind === "image" ? n.content.prompt : undefined,
    }));
}

/** Dispatch to the correct type-specific panel component. */
export function renderNodePanel(node: WorkflowNode, ctx: NodePanelContext) {
  const { workflow, shotQueue, worldbook, onContentChange, mentionItems, onDirectorRouteChange, onOpenDirectorDesk, onOpenEditor, agentBridge } = ctx;
  const handleChange = (content: NodeContent) => onContentChange(node.id, content);
  // G8：世界书 style + tone 拼一句风格描述（空世界书不注入）
  const worldbookStyle = [worldbook?.style, worldbook?.tone, worldbook ? collectHardConstraints(worldbook) : ""].filter(Boolean).join("；") || undefined;

  // Check for upstream director node with reference video for video nodes
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  const upstreamDirector = upstream.find((n) => n.kind === "director" && n.directorReferenceVideo?.availableInSession);

  switch (node.kind) {
    case "text":
      return <TextPanel node={node} onContentChange={handleChange} />;
    case "script": {
      // 候选污染防御：本 script 已 spawn 的 result 媒体节点不进角色/构图候选
      // （compositionImages 由 characterNodes 的 image 子集派生，同源排除）。
      const spawnedIds = new Set(workflow.edges
        .filter((e) => e.kind === "result" && e.source.nodeId === node.id)
        .map((e) => e.target.nodeId));
      return <ScriptPanel node={node} projectId={workflow.projectId} shotQueue={shotQueue} worldbookStyle={worldbookStyle} onContentChange={(c: unknown) => handleChange(c as Parameters<typeof handleChange>[0])} onSpawnMedia={makeScriptSpawn(node.id)} shotMedia={workflowShotMedia(workflow, node.id)} characterNodes={workflow.nodes.filter((n) => (n.kind === "character" || (n.kind === "image" && n.content?.kind === "image")) && !spawnedIds.has(n.id))} directorCaptures={directorCaptureOptions(workflow)} referenceOptions={referenceOptions(workflow).filter((o) => !(spawnedIds as Set<string>).has(o.id))} assetIdOfNode={workflowAssetIdOfNode(workflow)} audioNodes={workflow.nodes.filter((n) => n.kind === "audio").map((n) => ({ nodeId: n.id, label: n.title, assetId: workflowAssetIdOfNode(workflow)(n.id) }))}
        videoNodes={workflow.nodes.filter((n) => n.kind === "video" && n.content?.kind === "video" && Boolean(n.content.videoUrl)).map((n) => ({ nodeId: n.id, url: n.content?.kind === "video" ? n.content.videoUrl : undefined }))}
        hasDerivedImage={(nodeId) => workflow.edges.some((e) => e.kind === "reference" && e.target.nodeId === nodeId
          && workflow.nodes.some((src) => src.id === e.source.nodeId && (src.content?.kind === "image" && Boolean(src.content.url || src.content.assetIds?.length))))}
        onOpenEditor={onOpenEditor} agentBridge={agentBridge} />;
    }
    case "image":
      return <ImagePanel node={node} projectId={workflow.projectId} onContentChange={handleChange} mentionItems={mentionItems} />;
    case "video": {
      // LibTV1.5 素材职责：入边参考卡（含已标注 note）供面板逐张标注。
      const nodeMap = new Map(workflow.nodes.map((item) => [item.id, item]));
      return <VideoPanel node={node} projectId={workflow.projectId} onContentChange={handleChange} mentionItems={mentionItems} upstreamDirectorVideo={upstreamDirector?.directorReferenceVideo} references={getIncomingComposerReferences(node, workflow.edges, nodeMap)} assetIdOfNode={workflowAssetIdOfNode(workflow)} />;
    }
    case "audio":
      return <AudioPanel node={node} onContentChange={handleChange} />;
    case "character":
      return <CharacterPanel node={node} projectId={workflow.projectId} onContentChange={handleChange} />;
    case "scene":
      return <ScenePanel node={node} onContentChange={handleChange} />;
    case "config":
      // 影策对齐（project.tsx:2182）：配置节点的编辑面在弹窗，内容是专属配置
      // Composer（模式/渠道/参数 + 技能引用）。复用卡上同一实现，不另造一套。
      return <ConfigNodeLeaf node={node} projectId={workflow.projectId} onTryAction={noopTryAction} />;
    case "director":
      return <RoutePanel node={node} onRouteChange={(route) => onDirectorRouteChange(node.id, route)} onOpenDirectorDesk={() => onOpenDirectorDesk(node.id)} />;
    case "smart-clip":
      return <NodePlaceholderPanel title="智能剪辑" description="成片时间线锚定在本节点：多轨剪辑（拖动/修剪/切分/转场）、资产投递与导出都在剪辑页签完成。" actionLabel="打开剪辑页签" hint="故事板镜序是默认初始化源；视频/音频节点连线进来可作补充素材。" onAction={onOpenEditor} />;
    default:
      // 只有退役 kind（shot/frame-analysis）才落「已停用」；白名单新增 kind
      // （markdown/svg/html/chart/panorama/compare/colorgrade/media-conversion/
      // batch-table/skill/config/drawing/frame）尚未提供专属参数面板，但它们
      // 是可用节点，不能显示成已下线。
      if (isRetiredNodeKind(node.kind)) {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center" data-node-retired-panel>
            <div className="text-sm font-bold text-ink-muted">已停用节点</div>
            <p className="max-w-[300px] text-[12px] leading-5 text-ink-floor">该节点类型已下线，内容不再可编辑；可在画布中选中后删除。</p>
          </div>
        );
      }
      return (
        <NodePlaceholderPanel
          title={nodeKindMeta[node.kind]?.label ?? node.title}
          description="该节点在画布上直接编辑与查看；此处暂未提供专属参数面板。"
          hint="连线与引用遵循节点能力注册表；生成与结果落点见画布内节点工具条。"
        />
      );
  }
}
