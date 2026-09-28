import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { AgentPanelPrefill } from "@/components/agent/agent-panel-types";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { StoryboardItem } from "./storyboard-data";

type StoryboardActionDeps = {
  focusAgentOnNode: (nodeId: WorkflowNodeId, locate?: boolean, options?: { follow?: boolean }) => void;
  locateNode: (nodeId: WorkflowNodeId) => void;
  setAgentPrefill: Dispatch<SetStateAction<AgentPanelPrefill | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
};

export function useStoryboardActions({ focusAgentOnNode, locateNode, setAgentPrefill, setDetailNodeId, setBanner }: StoryboardActionDeps) {
  const onAddToChat = useCallback((item: StoryboardItem) => {
    focusAgentOnNode(item.nodeId, false, { follow: false });
    const attachment = item.assetId
      ? { kind: "asset" as const, assetId: item.assetId, label: item.title }
      : { kind: "node" as const, nodeId: item.nodeId, label: item.title };
    setAgentPrefill((current) => ({
      token: (current?.token ?? 0) + 1,
      text: "",
      attachments: [attachment],
    }));
    setBanner(`已将 ${item.title} 添加到对话。`);
  }, [focusAgentOnNode, setAgentPrefill, setBanner]);

  const onOpenDetails = useCallback((nodeId: WorkflowNodeId) => {
    locateNode(nodeId);
    setDetailNodeId(nodeId);
  }, [locateNode, setDetailNodeId]);

  return { onAddToChat, onOpenDetails };
}
