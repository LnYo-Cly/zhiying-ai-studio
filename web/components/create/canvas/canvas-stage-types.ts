import type { DragEventHandler, MouseEventHandler, PointerEvent, PointerEventHandler, RefObject } from "react";
import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type {
  NodeContent,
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
import type { ConnectionDraft, ConnectionPreview, QuickConnectRequest } from "./canvas-types";

export type CanvasStageProps = {
  viewportRef: RefObject<HTMLDivElement | null>;
  rootRef: RefObject<HTMLDivElement | null>;
  patternRef: RefObject<SVGPatternElement | null>;
  /** 网格子元素 ref：点阵时是 circle，网格线时是 path（applyCanvasPatternAttributes 按 tagName 分派）。 */
  dotRef: RefObject<SVGGraphicsElement | null>;
  viewportClassName: string;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  /** 命令式视口快路径的事实源；滚轮、动画和小地图更新后由 ref 重申 DOM。 */
  canvasZoomRef: { current: number };
  canvasPanRef: { current: { x: number; y: number } };
  canvasGridSize: number;
  canvasDotRadius: number;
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
  onAddSelectionToChat: () => void;
  onSaveSelectionToAssets?: () => void;
  onBatchDownloadSelection?: () => void;
  onRunSelection?: () => void;
  runnableSelectionCount?: number;
  multiSelectBusy?: boolean;
  onBackgroundClick: MouseEventHandler<HTMLElement>;
  onDoubleClick: MouseEventHandler<HTMLElement>;
  onContextMenu: MouseEventHandler<HTMLElement>;
  onPointerDown: PointerEventHandler<HTMLElement>;
  marqueeRect?: { left: number; top: number; width: number; height: number } | null;
  onDrop: DragEventHandler<HTMLDivElement>;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
  onDeleteEdge: (edgeId: WorkflowEdgeId) => void;
  onReconnectEdge?: (edgeId: WorkflowEdgeId) => void;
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
  onGroupAction?: (groupId: string, action: "collapse" | "expand" | "dissolve" | "rename", title?: string) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
  onInlineContentChange: (nodeId: WorkflowNodeId, document: RichTextDocument) => void;
  onCloseInlineEdit: () => void;
  onExpandInlineEdit: (nodeId: WorkflowNodeId) => void;
  onComposerClose: () => void;
  onOpenTextEditor: (nodeId: WorkflowNodeId) => void;
  onExpandTextEditor: (nodeId: WorkflowNodeId) => void;
  onPromptCommit: (nodeId: WorkflowNodeId, prompt: string) => void;
  onInstructionSubmit: (nodeId: WorkflowNodeId, prompt: string) => void;
  onNodeContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveComposerReference: (edgeId: string) => void;
  onAddComposerReference?: (sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => void;
  onAddComposerReferenceFromAsset?: (targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => void;
  assetLibrary?: AssetLibrary | null;
  onComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId">; imageIndex?: number; deriveToNewNode?: boolean }) => void;
  onCloseMenu: () => void;
  onPickMenu: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
  onPickMenuResource: (action: "upload" | "history") => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  onCloseQuickConnect: () => void;
  onPickQuickConnect: (kind: QuickConnectOption["kind"]) => void;
  isLegalConnectionTarget: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => boolean;
  onEnsureComposerInView?: (node: WorkflowNode) => void;
  dragExemptNodeIds?: Set<WorkflowNodeId>;
};
