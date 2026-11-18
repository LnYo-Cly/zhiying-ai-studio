"use client";

import { getWorkflowNodeTemplate, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { readTextFontSize } from "@/lib/zhiying/canvas-node-data";
import { nodeHasMediaContent, nodeHasTextContent } from "./canvas-utils";
import { refineActionsFor } from "./node-refine-actions";
import { TextNodeContentToolbar } from "./workflow-node-card-header";
import { MediaNodeContentToolbar } from "./media-node-toolbar";

/** 头条动作事件：页面级头条不持有卡内状态（lightbox/inpaint），经事件交回卡片分发。 */
export const NODE_HEADBAR_ACTION_EVENT = "zhiying:node-headbar-action";

export function emitNodeHeadbarAction(nodeId: string, action: string) {
  window.dispatchEvent(new CustomEvent(NODE_HEADBAR_ACTION_EVENT, { detail: { nodeId, action } }));
}

/** 页面级节点头条（对齐影策 hover 浮动条）：锚在节点顶边中点，工具条本体
 *  复用既有 pill（-58px 上置）；贴顶时调用方挂 flipped 翻到节点下方。 */
export function CanvasNodeHeadBar({ node, flipped, editing, onKeep, onLeave }: {
  node: WorkflowNode;
  /** 节点上缘逼近视口顶（<112px 屏幕）时翻到下方。 */
  flipped: boolean;
  editing: boolean;
  /** 指针进入条体：取消隐藏计时；离开：重计 120ms。 */
  onKeep: () => void;
  onLeave: () => void;
}) {
  const template = getWorkflowNodeTemplate(node.kind);
  const mediaKind = node.kind === "image" || node.kind === "video" || node.kind === "audio" ? node.kind : null;
  const showText = nodeHasTextContent(node) && !editing;
  const showMedia = Boolean(mediaKind) && nodeHasMediaContent(node) && node.status !== "generating";
  if (!template || (!showText && !showMedia)) return null;
  return (
    <div
      className="pointer-events-none absolute z-40 h-0 w-0"
      style={{ left: node.box.x + node.box.width / 2, top: node.box.y, "--node-box-h": `${node.box.height}px` } as React.CSSProperties}
      data-node-headbar
      data-node-id={node.id}
      {...(flipped ? { "data-headbar-below": "" } : {})}
      onPointerEnter={onKeep}
      onPointerLeave={onLeave}
    >
      {showText ? (
        <TextNodeContentToolbar
          nodeId={node.id}
          fontSize={readTextFontSize(node)}
          locked={node.locked === true}
          onDownload={() => emitNodeHeadbarAction(node.id, "text-download")}
          onExpand={() => emitNodeHeadbarAction(node.id, "text-expand")}
        />
      ) : null}
      {showMedia && mediaKind ? <MediaNodeContentToolbar kind={mediaKind} nodeId={node.id} refineActions={refineActionsFor(node)} onAction={(action) => emitNodeHeadbarAction(node.id, action)} /> : null}
    </div>
  );
}
