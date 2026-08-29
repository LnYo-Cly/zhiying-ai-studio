import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { newSceneId } from "@/lib/zhiying/script-storyboard";
import { getSpawnPosition } from "../canvas/canvas-utils";

/**
 * Agent「镜头脚本」Skill → 画布 script 节点桥（双入口分流的小白路径）：
 * Skill 是预填 prompt 型（use-agent-session.handleUseSkill），Agent 纯文本回复没有
 * preview/apply 落画布通道，所以由消息流里的「创建分镜脚本」按钮派发本事件，
 * 画布侧建 script 节点（V2 content：screenplay.source + 首场 body 预填）并打开详情抽屉。
 */
export const AGENT_TO_SCRIPT_EVENT = "zhiying:agent-to-script";

export function dispatchAgentToScript(text: string) {
  window.dispatchEvent(new CustomEvent(AGENT_TO_SCRIPT_EVENT, { detail: { text } }));
}

/** 镜头脚本 Skill 预填 prompt：给结构化引导（剧本格式/一句话梗概也可落画布），其余 Skill 维持通用模板。 */
export function agentSkillPrompt(skillId: string, name: string): string {
  if (skillId === "skill_shot_script" || /镜头脚本|剧本/u.test(name)) {
    return `使用技能「${name}」帮我写短剧镜头脚本。要求：按剧本格式输出，每场以场景头（INT./EXT. 地点 - 时间）开头，场内是动作与对白正文；如果我只给了一句话梗概，请先扩写成完整剧本再输出。`;
  }
  return `使用技能「${name}」帮我开始创作`;
}

type AgentToScriptArgs = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
};

export function attachAgentToScriptListener(args: AgentToScriptArgs) {
  const onToScript = (event: Event) => {
    const text = ((event as CustomEvent<{ text?: string }>).detail?.text ?? "").trim();
    if (!text) return;
    const firstLine = text.split("\n").map((line) => line.replace(/^#+\s*/u, "").trim()).find(Boolean) ?? "";
    // ponytail: 基于闭包 workflow 直接建节点（同 attachSaveReferenceListener），连续快速点击
    // 会各基于旧快照互覆盖——按钮点击间隔下可接受，需要串行时改函数式更新。
    const inserted = addWorkflowNode(args.workflow, "script", getSpawnPosition("script", undefined, args.workflow), {
      title: firstLine.slice(0, 24) || "分镜脚本",
      content: {
        kind: "script",
        screenplay: { format: "plain", source: text },
        scenes: [{
          id: newSceneId(),
          heading: firstLine.slice(0, 40) || "第 1 场",
          synopsis: "",
          body: text,
          characterRefs: [],
          shots: [],
        }],
      },
    });
    if (!inserted.nodeId) return;
    args.setWorkflow(inserted.workflow);
    args.setSelectedNodeId(inserted.nodeId);
    args.setDetailNodeId(inserted.nodeId);
    args.setBanner("已把 Agent 剧本落到画布分镜脚本节点，可在抽屉里直接拆镜。");
  };
  window.addEventListener(AGENT_TO_SCRIPT_EVENT, onToScript);
  return () => window.removeEventListener(AGENT_TO_SCRIPT_EVENT, onToScript);
}
