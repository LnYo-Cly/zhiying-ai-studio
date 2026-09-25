import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import {
  appendNodeGroup,
  createPileGroup,
  getWorkflowNode,
  isPileGroup,
  PILE_MAX_MEMBERS,
  PILEABLE_KINDS,
  setGroupCollapsed,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { isRenderableNode } from "../canvas/canvas-utils";

/**
 * G2 ③ 堆叠命令总线（与 zhiying:canvas-upload-media / node-set-primary 同一惯例）：
 * 多选栏 / 堆叠卡 / 画廊浮层是画布叶子组件，动作经 window CustomEvent 上行到
 * workspace 命令层，不穿透 stage 属性链。PILE_OPEN 由 canvas-stage 的画廊挂载点消费。
 */
export const PILE_OPEN_EVENT = "zhiying:pile-open";
export const PILE_SELECTION_EVENT = "zhiying:pile-selection";
export const PILE_MEMBER_OPEN_EVENT = "zhiying:pile-member-open";
export const PILE_SEND_AGENT_EVENT = "zhiying:pile-send-agent";

function dispatch(name: string, detail: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

/** 堆叠卡点击 → 开画廊（detail.groupId）。 */
export function emitPileOpen(groupId: string) {
  dispatch(PILE_OPEN_EVENT, { groupId });
}

/** 多选栏「堆叠」→ 把所选节点收成一个 pile 组（detail.nodeIds）。 */
export function emitPileSelection(nodeIds: WorkflowNodeId[]) {
  dispatch(PILE_SELECTION_EVENT, { nodeIds });
}

/** 画廊成员点击 → 展开所属堆叠并定位节点（detail.groupId + nodeId）。 */
export function emitPileMemberOpen(groupId: string, nodeId: WorkflowNodeId) {
  dispatch(PILE_MEMBER_OPEN_EVENT, { groupId, nodeId });
}

/** 画廊「整堆送Agent」→ 成员 id 全量进 Agent 引用（detail.nodeIds）。 */
export function emitPileSendAgent(nodeIds: WorkflowNodeId[]) {
  dispatch(PILE_SEND_AGENT_EVENT, { nodeIds });
}

/** 可入堆叠的成员：渲染层真实节点 + 结果/媒体 kind（PILEABLE_KINDS）。 */
function pileableMembers(workflow: WorkflowDocument, nodeIds: readonly WorkflowNodeId[]): WorkflowNodeId[] {
  return nodeIds.filter((id) => {
    const node = getWorkflowNode(workflow, id);
    return Boolean(node && isRenderableNode(node) && PILEABLE_KINDS.has(node.kind));
  });
}

export type PileCommandArgs = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot: () => void;
  setBanner: (message: string) => void;
  sendSelectionToChat: (nodeIds: WorkflowNodeId[]) => void;
  locateNode: (nodeId: WorkflowNodeId) => void;
  /** 堆叠落定后把已隐藏成员移出多选集（与组折叠的选中清理同款）。 */
  onPiled?: (memberIds: WorkflowNodeId[]) => void;
};

/** 手动堆叠：≥2 个媒体/结果节点收成一个 kind:"pile" 折叠组（≤50，单快照一次撤销）。 */
function pileSelection(args: PileCommandArgs, nodeIds: readonly WorkflowNodeId[]) {
  const members = pileableMembers(args.workflow, nodeIds);
  if (members.length < 2) {
    args.setBanner("堆叠需要至少 2 个图片/视频/音频/文本节点。");
    return;
  }
  if (members.length > PILE_MAX_MEMBERS) {
    args.setBanner(`一个堆叠最多收 ${PILE_MAX_MEMBERS} 个节点（本次 ${members.length} 个），请减少选择。`);
    return;
  }
  args.pushCanvasSnapshot();
  args.setWorkflow((current) => appendNodeGroup(current, createPileGroup({
    id: `pile_${Date.now().toString(36)}`,
    title: `堆叠 ${(current.groups ?? []).filter(isPileGroup).length + 1}`,
    nodeIds: pileableMembers(current, nodeIds),
  })));
  args.onPiled?.(members);
  args.setBanner(`已堆叠 ${members.length} 个节点；点击堆叠卡可开画廊。`);
}

/** 画廊成员点开：堆叠展开（单快照），节点定位选中；成员仍在 workflow 里，只是回到渲染面。 */
function openPileMember(args: PileCommandArgs, groupId: string | undefined, nodeId: WorkflowNodeId | undefined) {
  if (!groupId || !nodeId) return;
  const group = (args.workflow.groups ?? []).find((item) => item.id === groupId);
  if (group?.collapsed) {
    args.pushCanvasSnapshot();
    args.setWorkflow((current) => setGroupCollapsed(current, groupId, false));
  }
  args.locateNode(nodeId);
}

/** 命令侧监听（PILE_OPEN 不在这里——它只开画廊浮层，由 canvas-stage 自己消化）。 */
export function attachPileCommandListener(read: () => PileCommandArgs) {
  const onSelection = (event: Event) => {
    const nodeIds = (event as CustomEvent<{ nodeIds?: WorkflowNodeId[] }>).detail?.nodeIds;
    if (nodeIds?.length) pileSelection(read(), nodeIds);
  };
  const onMemberOpen = (event: Event) => {
    const detail = (event as CustomEvent<{ groupId?: string; nodeId?: WorkflowNodeId }>).detail;
    openPileMember(read(), detail?.groupId, detail?.nodeId);
  };
  const onSendAgent = (event: Event) => {
    const nodeIds = (event as CustomEvent<{ nodeIds?: WorkflowNodeId[] }>).detail?.nodeIds;
    if (nodeIds?.length) read().sendSelectionToChat(nodeIds);
  };
  window.addEventListener(PILE_SELECTION_EVENT, onSelection);
  window.addEventListener(PILE_MEMBER_OPEN_EVENT, onMemberOpen);
  window.addEventListener(PILE_SEND_AGENT_EVENT, onSendAgent);
  return () => {
    window.removeEventListener(PILE_SELECTION_EVENT, onSelection);
    window.removeEventListener(PILE_MEMBER_OPEN_EVENT, onMemberOpen);
    window.removeEventListener(PILE_SEND_AGENT_EVENT, onSendAgent);
  };
}

/** 挂一次始终读最新参数：locateNode/sendSelectionToChat 每渲染换身份，args-ref 免反复重挂。 */
export function usePileCommandEvents(args: PileCommandArgs) {
  const ref = useRef(args);
  useEffect(() => { ref.current = args; });
  useEffect(() => attachPileCommandListener(() => ref.current), []);
}
