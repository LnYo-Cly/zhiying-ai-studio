"use client";

import { getWorkflowNode } from "@/lib/zhiying/workflow-model";
import { buildDirectorDeskContext, readString } from "./director-desk-utils";
import { CanvasWorkspaceView } from "./canvas-workspace-view";
import { canvasHelp } from "./canvas-types";
import { useAgentWorkspace } from "../hooks/use-agent-workspace";
import { useCanvasWorkspaceCommands } from "../hooks/use-canvas-workspace-commands";
import { useCanvasWorkspaceRuntime } from "../hooks/use-canvas-workspace-runtime";
import { useCanvasWorkspaceSetup } from "../hooks/use-canvas-workspace-setup";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";

export function CanvasWorkspace({ launch }: { launch: CanvasLaunchParams }) {
  const setup = useCanvasWorkspaceSetup(launch);
  const selectedNode = setup.selectedNodeId ? getWorkflowNode(setup.workflow, setup.selectedNodeId) : undefined;
  const selectedWorldbookEntry = setup.worldbook.entries.find((entry) => entry.id === setup.worldbookSelectedId);
  const agent = useAgentWorkspace({ initialPrompt: launch.prompt, initialSessionId: launch.sessionId, seedWorkflow: setup.seedWorkflow, workflow: setup.workflow, worldbook: setup.worldbook, selectedNodeId: setup.selectedNodeId, agentTargetTitle: selectedNode?.title ?? selectedWorldbookEntry?.title ?? null, setWorkflow: setup.setWorkflow, setWorldbook: setup.setWorldbook, setBanner: setup.setBanner, scrollNodesIntoView: setup.scrollNodesIntoView, readString, setSelectedNodeId: setup.setSelectedNodeId });
  const onLocalWorkspaceLoaded = (nextWorkflow: typeof setup.workflow, nextWorldbook: typeof setup.worldbook, snapshots: Parameters<typeof agent.setAgentSnapshots>[0]) => {
    setup.setWorkflow(nextWorkflow);
    setup.setWorldbook(nextWorldbook);
    setup.setSelectedNodeId(null); setup.setSelectedEdgeId(null); setup.setConnectionDraft(null); setup.setMenuOpen(false); setup.setMenuAnchorNodeId(null); setup.setMenuPosition(null); setup.setDragDraft(null); setup.setPanDraft(null); setup.setConnectionPreview(null); setup.setDirectorDesk(null); setup.setBanner(setup.launchBanner || canvasHelp); setup.setWorkspaceView("workflow"); setup.setWorldbookSelectedId(null); agent.setAgentMessages(setup.launchAgentNote ? [{ id: "launch_params", role: "assistant", text: setup.launchAgentNote }] : []); agent.setAgentPreview(null); agent.setAgentSnapshots(snapshots); setup.restoreCanvasViewport();
  };
  const runtime = useCanvasWorkspaceRuntime({ setup, onLocalWorkspaceLoaded });
  const commands = useCanvasWorkspaceCommands(setup, runtime, agent);
  return <CanvasWorkspaceView {...setup} {...runtime} {...commands} buildDirectorDeskContext={buildDirectorDeskContext} />;
}
