import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";
import { getSpawnPosition } from "../canvas/canvas-utils";

export const SCRIPT_ACTION_BOARDS_EVENT = "zhiying:script-action-boards";

export function dispatchScriptActionBoards(nodeId: WorkflowNodeId) {
  window.dispatchEvent(new CustomEvent<{ nodeId: WorkflowNodeId }>(SCRIPT_ACTION_BOARDS_EVENT, {
    detail: { nodeId },
  }));
}

/** 动作板标记：image 节点 config.actionBoardShotId = 所属 shot.id（已存在跳过）。 */
const BOARD_MARKER = "actionBoardShotId";

/**
 * 动作拆分 12 宫格提示词（影策 createScriptActionBoards 对照）：
 * 严格 3 列 4 行 + 本镜剧情 + 角色 + 时序动作要求。
 */
export function assembleActionBoardPrompt(shot: StoryboardShot): string {
  return [
    "生成一张电影动作拆分 12 宫格参考图，严格 3 列 4 行，12 个格子清晰分隔，保持同一角色、服装、场景和光线连续。",
    `镜头 ${shot.number}：${shot.visual || shot.dialogue || "根据镜头剧情补全动作"}`,
    shot.castNames?.length ? `角色：${shot.castNames.join("、")}` : "",
    "按时间顺序展示动作起势、推进、转折、落点和结束姿态，不要添加文字、边框标题或额外画面。",
  ].filter(Boolean).join("\n");
}

/**
 * 动作拆分 12 宫格（影策对照之知影版）：每镜 spawn 图片节点 + 参考边回连。
 * 生成提交走各节点 Composer（知影无通用图片节点队列，不合流进 shotQueue）。
 */
export function attachScriptActionBoardsListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
}): () => void {
  const onBoards = (event: Event) => {
    const nodeId = (event as CustomEvent<{ nodeId?: WorkflowNodeId }>).detail?.nodeId;
    const script = nodeId ? args.workflow.nodes.find((n) => n.id === nodeId) : undefined;
    const content = script?.content;
    if (!script || script.kind !== "script" || !content || content.kind !== "script" || !("scenes" in content)) return;
    const shots = content.scenes.flatMap((scene) => scene.shots);
    if (!shots.length) {
      args.setBanner("没有可拆分的镜头。");
      return;
    }
    const existing = new Set(
      args.workflow.nodes
        .filter((n) => n.kind === "image")
        .map((n) => (n.config as Record<string, unknown> | undefined)?.[BOARD_MARKER])
        .filter((id): id is string => typeof id === "string"),
    );
    const pending = shots.filter((shot) => !existing.has(shot.id));
    if (!pending.length) {
      args.setBanner("动作拆分板已存在。");
      return;
    }
    args.setWorkflow((current) => {
      const source = current.nodes.find((n) => n.id === nodeId);
      if (!source) return current;
      let next = current;
      for (const shot of pending) {
        const inserted = addWorkflowNode(next, "image", getSpawnPosition("image", source, next), {
          title: `镜头 ${shot.number} · 动作板`,
          content: { kind: "image", prompt: assembleActionBoardPrompt(shot) },
          config: { [BOARD_MARKER]: shot.id },
        });
        if (!inserted.nodeId) continue;
        const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference");
        next = wired.edgeId ? wired.workflow : inserted.workflow;
      }
      return next;
    });
    args.setBanner(`已创建 ${pending.length} 个动作拆分板，逐个经 Composer 提交生成。`);
  };
  window.addEventListener(SCRIPT_ACTION_BOARDS_EVENT, onBoards);
  return () => window.removeEventListener(SCRIPT_ACTION_BOARDS_EVENT, onBoards);
}
