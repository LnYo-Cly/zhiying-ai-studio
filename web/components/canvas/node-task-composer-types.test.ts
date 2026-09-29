import { describe, expect, test } from "vitest";
import { isTaskComposerNode, NODE_TASK_META } from "./node-task-composer-types";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

function nodeOf(kind: string, status: WorkflowNode["status"] = "default"): WorkflowNode {
  return { id: "n1", kind, status } as unknown as WorkflowNode;
}

describe("isTaskComposerNode", () => {
  test("smart-clip / director 是任务条宿主", () => {
    expect(isTaskComposerNode(nodeOf("smart-clip"))).toBe(true);
    expect(isTaskComposerNode(nodeOf("director"))).toBe(true);
  });

  test("媒体节点与普通节点不挂任务条", () => {
    for (const kind of ["text", "image", "video", "audio", "script", "character", "scene"]) {
      expect(isTaskComposerNode(nodeOf(kind))).toBe(false);
    }
  });

  test("generating 态不挂任务条", () => {
    expect(isTaskComposerNode(nodeOf("smart-clip", "generating"))).toBe(false);
    expect(isTaskComposerNode(null)).toBe(false);
  });

  test("每种宿主 kind 都有业务 meta", () => {
    expect(NODE_TASK_META["smart-clip"].taskLabel).toBe("剪辑任务");
    expect(NODE_TASK_META["director"].taskLabel).toBe("导演任务");
    for (const meta of Object.values(NODE_TASK_META)) {
      expect(meta.placeholder.length).toBeGreaterThan(0);
      expect(meta.submitLabel).not.toContain("Agent");
      expect(meta.presets.length).toBeGreaterThan(0);
    }
  });
});
