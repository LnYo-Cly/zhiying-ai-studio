"use client";

import { readString } from "./director-desk-utils";
import { CanvasWorkspaceView } from "./canvas-workspace-view";
import { canvasHelp } from "./canvas-types";
import { buildDramaWorkflowTemplate, type DramaTemplateId } from "@/lib/zhiying/drama-workflow-templates";
import { buildImageAssetWorkflow, IMAGE_ASSET_PRESETS } from "@/lib/zhiying/image-asset-draft";
import { buildOpeningDraft } from "@/lib/zhiying/opening-draft";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useAgentWorkspace } from "../hooks/use-agent-workspace";
import { useCanvasWorkspaceCommands } from "../hooks/use-canvas-workspace-commands";
import { useCanvasWorkspaceRuntime } from "../hooks/use-canvas-workspace-runtime";
import { useCanvasWorkspaceSetup } from "../hooks/use-canvas-workspace-setup";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";

const EMPTY_OPENING_PROMPT = "一位主角在雨夜城市里发现一条线索";

export function CanvasWorkspace({ launch }: { launch: CanvasLaunchParams }) {
  const setup = useCanvasWorkspaceSetup(launch);
  const agent = useAgentWorkspace({ initialPrompt: launch.prompt, initialSessionId: launch.sessionId, seedWorkflow: setup.seedWorkflow, workflow: setup.workflow, worldbook: setup.worldbook, selectedNodeId: setup.selectedNodeId, setWorkflow: setup.setWorkflowSynced, setWorldbook: setup.setWorldbookSynced, setBanner: setup.setBanner, scrollNodesIntoView: setup.scrollNodesIntoView, readString, setSelectedNodeId: setup.setSelectedNodeId });
  const onLocalWorkspaceLoaded = (nextWorkflow: typeof setup.workflow, nextWorldbook: typeof setup.worldbook, snapshots: Parameters<typeof agent.setAgentSnapshots>[0]) => {
    setup.setWorkflowSynced(nextWorkflow);
    setup.setWorldbookSynced(nextWorldbook);
    setup.setSelectedNodeId(null); setup.setSelectedEdgeId(null); setup.setConnectionDraft(null); setup.setMenuOpen(false); setup.setMenuAnchorNodeId(null); setup.setMenuPosition(null); setup.setDragDraft(null); setup.setPanDraft(null); setup.setConnectionPreview(null); setup.setDirectorDesk(null); setup.setBanner(setup.launchBanner || canvasHelp); setup.setWorkspaceView("workflow"); setup.setWorldbookSelectedId(null); agent.setAgentMessages(setup.launchAgentNote ? [{ id: "launch_params", role: "assistant", text: setup.launchAgentNote }] : []); agent.setAgentPreview(null); agent.setAgentSnapshots(snapshots); setup.restoreCanvasViewport();
  };
  const runtime = useCanvasWorkspaceRuntime({ setup, onLocalWorkspaceLoaded });
  const commands = useCanvasWorkspaceCommands(setup, runtime, agent);
  function applyTemplate(workflow: typeof setup.workflow, worldbook: typeof setup.worldbook, banner: string) {
    setup.pushCanvasSnapshot();
    setup.setWorkflowSynced(workflow);
    setup.setWorldbookSynced(worldbook);
    setup.setSelectedNodeId(null); setup.setSelectedNodeIds(new Set()); setup.setSelectedEdgeId(null);
    setup.setConnectionDraft(null); setup.setConnectionPreview(null); setup.setQuickConnect(null);
    setup.setMenuOpen(false); setup.setMenuAnchorNodeId(null); setup.setMenuPosition(null); setup.setContextMenu(null);
    setup.setDetailNodeId(null); setup.setRichTextNodeId(null); setup.setEditingTextNodeId(null); setup.setRichTextReturnMode(null);
    setup.setComposerNodeId(null); setup.setWorldbookSelectedId(null); setup.setWorkspaceView("workflow");
    setup.fitCanvas(workflow);
    setup.setBanner(banner);
  }
  function handleEmptyTemplate(flow: string) {
    if (flow === "clip") {
      commands.insertNode("smart-clip");
      return;
    }
    if (flow === "opening") {
      const prompt = setup.workflow.prompt.trim() || launch.prompt.trim() || EMPTY_OPENING_PROMPT;
      const draft = buildOpeningDraft({ ...launch, prompt, hasPrompt: true, projectId: setup.workflow.projectId });
      applyTemplate(draft.workflow, draft.worldbook, "已载入剧本 → 分镜 → 视频模板。");
      return;
    }
    if (flow.startsWith("drama:")) {
      const templateId = flow.slice("drama:".length) as DramaTemplateId;
      const built = buildDramaWorkflowTemplate(templateId, setup.workflow.projectId);
      if (!built) return;
      applyTemplate(built.workflow, built.worldbook, `已载入「${built.meta.label}」模板。`);
      return;
    }
    if (flow.startsWith("image-assets:")) {
      const presetId = flow.slice("image-assets:".length);
      const preset = IMAGE_ASSET_PRESETS.find((item) => item.id === presetId);
      if (!preset) return;
      applyTemplate(buildImageAssetWorkflow(preset, setup.workflow.projectId), createDefaultWorldbook(setup.workflow.projectId), `已载入 AI 图片素材 · ${preset.title} 模板。`);
    }
  }
  return <CanvasWorkspaceView {...setup} {...runtime} {...commands} onEmptyTemplate={launch.readOnly ? undefined : handleEmptyTemplate} />;
}
