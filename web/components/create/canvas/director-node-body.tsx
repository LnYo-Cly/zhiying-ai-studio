"use client";

import { CanvasDirectorNodePanel } from "@/components/canvas/director/canvas-director-node-panel";
import type { DirectorNodeContentReader } from "@/lib/zhiying/director/director-preview";
import type { DirectorNodeRef } from "@/lib/zhiying/director/host-ports";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

function directorNodeRef(node: WorkflowNode): DirectorNodeRef {
  return {
    id: node.id,
    title: node.title,
    workflowTitle: node.title,
    directorShotId: node.directorScene?.shotId,
    directorPreviewNodeId: typeof node.config.directorPreviewNodeId === "string" ? node.config.directorPreviewNodeId : undefined,
  };
}

/** director 节点卡面：缩略图本体即全屏入口（3D-B 从 workflow-node-preview 拆出，贴 300 行门禁）。 */
export function DirectorNodeBody({ node, entry }: { node: WorkflowNode; entry: { onOpen: () => void; readNodeContent?: DirectorNodeContentReader } }) {
  return (
    <CanvasDirectorNodePanel
      node={directorNodeRef(node)}
      scene={node.directorScene?.scene ?? null}
      readNodeContent={entry.readNodeContent ?? (() => undefined)}
      onOpen={entry.onOpen}
    />
  );
}
