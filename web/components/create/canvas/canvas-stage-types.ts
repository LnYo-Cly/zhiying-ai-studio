import type { DragEventHandler, MouseEventHandler, PointerEvent, PointerEventHandler, RefObject } from "react";
import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type {
  NodeGroup,
  RichTextDocument,
  TryActionKind,
  WorkflowEdge,
  WorkflowEdgeId,
  WorkflowNode,
  WorkflowNodeId,
  WorkflowNodeKind,
  WorkflowPoint,
  WorkflowPortSide,
} from "@/lib/zhiying/workflow-model";
import type { QuickConnectOption } from "@/components/canvas/node-quick-connect-panel";
import type { ComposerSettingsPatch } from "@/components/canvas/node-local-composer-types";
import type { NodeTaskSubmitFn } from "@/components/canvas/use-node-task";
import type { ConnectionDraft, ConnectionPreview, QuickConnectRequest } from "./canvas-types";

export type CanvasStageProps = {
  viewportRef: RefObject<HTMLDivElement | null>;
  rootRef: RefObject<HTMLDivElement | null>;
  /** 屏幕坐标网格层 ref：背景位/尺寸由 applyCanvasGridBackground 逐帧直写。 */
  gridRef: RefObject<HTMLDivElement | null>;
  viewportClassName: string;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  /** 命令式视口快路径的事实源；滚轮、动画和小地图更新后由 ref 重申 DOM。 */
  canvasZoomRef: { current: number };
  canvasPanRef: { current: { x: number; y: number } };
  /** 画布外观-网格样式：dot=点阵 / line=网格线 / none=空白（缺省 dot）。 */
  gridStyle?: "dot" | "line" | "none";
  displayedEdges: WorkflowEdge[];
  referenceEdges: WorkflowEdge[];
  projectId?: string;
  nodeMap: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  selectedNodeIds?: Set<WorkflowNodeId>;
  visibleNodes: WorkflowNode[];
  highlightedNodeIds: Set<WorkflowNodeId>;
  connectionDraft: ConnectionDraft | null;
  connectionPreview: ConnectionPreview | null;
  dragDraft: { nodeId: string | null } | null;
  multiDragDraft: { ids?: string[] } | null;
  selectedNode?: WorkflowNode;
  composerNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  menuOpen: boolean;
  menuAnchorLabel: string | null;
  menuPosition: WorkflowPoint | null;
  quickConnect: QuickConnectRequest | null;
  quickConnectOptions: QuickConnectOption[];
  groups: NodeGroup[];
  multiSelectNodes: WorkflowNode[];
  onArrangeSelection: () => void;
  onDuplicateSelection: () => void;
  onGroupSelection: () => void;
  onGroupStoryboardSelection?: () => void;
  onGroupReferenceSelection?: () => void;
  onBatchConnectSelection?: () => void;
  onAddSelectionToChat: () => void;
  onSaveSelectionToAssets?: () => void;
  onBatchDownloadSelection?: () => void;
  onRunSelection?: () => void;
  runnableSelectionCount?: number;
  onPromoteDraftSelection?: () => void;
  promotableDraftSelectionCount?: number;
  multiSelectBusy?: boolean;
  onBackgroundClick: MouseEventHandler<HTMLElement>;
  onDoubleClick: MouseEventHandler<HTMLElement>;
  onContextMenu: MouseEventHandler<HTMLElement>;
  onPointerDown: PointerEventHandler<HTMLElement>;
  marqueeRect?: { left: number; top: number; width: number; height: number } | null;
  onDrop: DragEventHandler<HTMLDivElement>;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
  onSelectNode: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  onFocusAgent: (nodeId: WorkflowNodeId) => void;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onDownloadText: (node: WorkflowNode) => void;
  onPortClick: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => void;
  onPortPointerDown: (nodeId: WorkflowNodeId, side: WorkflowPortSide, event: PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (nodeId: WorkflowNodeId, event: PointerEvent<HTMLElement>) => void;
  onResizeStart: (nodeId: WorkflowNodeId, event: PointerEvent<HTMLButtonElement>) => void;
  onTryAction: (action: TryActionKind, nodeId: WorkflowNodeId) => void;
  onMediaDimensions?: (nodeId: WorkflowNodeId, width: number, height: number) => void;
  onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: PointerEvent<HTMLElement>) => void;
  /** SEL-04 组管理：折叠/展开/解散/改名统一走这一个入口（B9）。 */
  onGroupAction?: (groupId: string, action: "collapse" | "expand" | "dissolve" | "rename" | "connect", title?: string) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
  onInlineContentChange: (nodeId: WorkflowNodeId, document: RichTextDocument) => void;
  onCloseInlineEdit: () => void;
  onExpandInlineEdit: (nodeId: WorkflowNodeId) => void;
  onComposerClose: () => void;
  onOpenTextEditor: (nodeId: WorkflowNodeId) => void;
  onExpandTextEditor: (nodeId: WorkflowNodeId) => void;
  onPromptCommit: (nodeId: WorkflowNodeId, prompt: string) => void;
  /** Composer 参数改动 → 节点 content（打组运行/重试按 content 重建请求）。 */
  onSettingsCommit: (nodeId: WorkflowNodeId, patch: ComposerSettingsPatch) => void;
  /** 节点业务任务提交（smart-clip/director 任务条）：返回任务句柄供轮询。 */
  onSubmitNodeTask: NodeTaskSubmitFn;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveComposerReference: (edgeId: string) => void;
  onAddComposerReference?: (sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => void;
  /** 参考拾取的当前目标节点（拾取中非空）：拖拽起手不得抢走选中，否则 composer 会被卸载。 */
  referencePickNodeIdRef: RefObject<WorkflowNodeId | null>;
  onAddComposerReferenceFromAsset?: (targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => void;
  assetLibrary?: AssetLibrary | null;
  onComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId">; imageIndex?: number; deriveToNewNode?: boolean }) => void;
  onCloseMenu: () => void;
  onPickMenu: (kind: WorkflowNodeKind, options?: { folder?: boolean }) => void;
  onPickMenuResource: (action: "upload" | "history") => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  onCloseQuickConnect: () => void;
  onPickQuickConnect: (kind: QuickConnectOption["kind"]) => void;
  isLegalConnectionTarget: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => boolean;
  dragExemptNodeIds?: Set<WorkflowNodeId>;
};
