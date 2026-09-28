"use client";

import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";

import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { DirectorDeskCapture, DirectorDeskExportReceipt, DirectorDeskReferenceVideo, DirectorDeskState } from "./canvas-types";

// 3D 预演台低频大件（three/R3F）：打开时才加载，整个 overlay 在动态边界内。
const DirectorWorkbenchOverlay = dynamic(() => import("./director-workbench-overlay").then((m) => m.DirectorWorkbenchOverlay), { ssr: false });

/** 画布内 directorDesk 状态的挂载点：打开即全屏浮层，关台回到画布。 */
export function DirectorOverlayMount({ directorDesk, workflow, onClose, onDeleteImageNode, onReceiveCaptures, onReceiveReferenceVideo, setBanner, setWorkflow }: {
  directorDesk: DirectorDeskState | null;
  workflow: WorkflowDocument;
  onClose: () => void;
  onDeleteImageNode: (nodeId: WorkflowNodeId) => void;
  onReceiveCaptures: (nodeId: WorkflowNodeId, captures: DirectorDeskCapture[]) => Promise<void>;
  onReceiveReferenceVideo: (nodeId: WorkflowNodeId, video: DirectorDeskReferenceVideo) => Promise<DirectorDeskExportReceipt>;
  setBanner: (value: string) => void;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
}) {
  if (!directorDesk) return null;
  return (
    <DirectorWorkbenchOverlay
      workflow={workflow}
      nodeId={directorDesk.nodeId}
      onClose={onClose}
      onDeleteImageNode={onDeleteImageNode}
      onReceiveCaptures={onReceiveCaptures}
      onReceiveReferenceVideo={onReceiveReferenceVideo}
      setBanner={setBanner}
      setWorkflow={setWorkflow}
    />
  );
}
