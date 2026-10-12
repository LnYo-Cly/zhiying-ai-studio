"use client";

import { createTextNodeContent, getRichTextDocument, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type NodeContent } from "@/lib/zhiying/workflow-model";
import { NodeDetailDrawer } from "@/components/canvas/node-detail-drawer";
import { RichTextEditorDialog } from "@/components/canvas/rich-text-editor-dialog";
import { buildNodePanelMentionItems } from "@/components/canvas/node-panel-registry";
import { NodePanelDialog } from "@/components/create/canvas/node-panel-dialog";
import type { ShotQueueControls } from "@/components/create/hooks/use-shot-queue";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { Route } from "@/lib/zhiying/route-editor";
import type { ScriptAgentBridge } from "@/lib/zhiying/script-doc";

/** 画布浮层组：节点详情抽屉 + 富文本展开编辑（从 canvas-workspace-view 拆出控规模）。 */
export function CanvasDetailOverlays({ workflow, detailNode, richTextNode, panelNode, shotQueue, worldbook, onCloseDetail, onClosePanel, onNodeContentChange, onLocateDetailNode, onDirectorRouteChange, onOpenDirectorDesk, onOpenEditor, onCloseRichText, agentBridge }: {
  workflow: WorkflowDocument;
  detailNode: WorkflowNode | null;
  richTextNode: WorkflowNode | null;
  /** 分派表「各自有面板」的 kind：单击节点弹窗目标。 */
  panelNode: WorkflowNode | null;
  shotQueue?: ShotQueueControls;
  worldbook: WorldbookDocument;
  onCloseDetail: () => void;
  onClosePanel: () => void;
  onNodeContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  onLocateDetailNode: (nodeId: WorkflowNodeId) => void;
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void;
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void;
  /** 成片 Tab「剪辑」入口：跳工作区剪辑页签。 */
  onOpenEditor: () => void;
  onCloseRichText: () => void;
  /** script 节点详情 →「设定」tab 的 Agent 就地确认桥。 */
  agentBridge?: ScriptAgentBridge;
}) {
  return (
    <>
      {richTextNode?.kind === "text" ? (
        <RichTextEditorDialog
          title={richTextNode.title}
          content={getRichTextDocument(richTextNode.content?.kind === "text" ? richTextNode.content : undefined)}
          onChange={(document) => onNodeContentChange(richTextNode.id, createTextNodeContent(document))}
          onClose={onCloseRichText}
        />
      ) : null}
      {panelNode ? (
        <NodePanelDialog
          node={panelNode}
          onClose={onClosePanel}
          ctx={{
            workflow,
            shotQueue,
            worldbook,
            onContentChange: onNodeContentChange,
            mentionItems: buildNodePanelMentionItems(workflow, panelNode.id),
            onDirectorRouteChange,
            onOpenDirectorDesk,
            onOpenEditor,
            agentBridge,
          }}
        />
      ) : null}
      {detailNode ? (
        <NodeDetailDrawer
          node={detailNode}
          workflow={workflow}
          shotQueue={shotQueue}
          worldbook={worldbook}
          onClose={onCloseDetail}
          onContentChange={onNodeContentChange}
          onLocateNode={onLocateDetailNode}
          onDirectorRouteChange={onDirectorRouteChange}
          onOpenDirectorDesk={onOpenDirectorDesk}
          onOpenEditor={onOpenEditor}
          agentBridge={agentBridge}
        />
      ) : null}
    </>
  );
}
