import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, parseWorkflow, serializeWorkflow } from "@/lib/zhiying/workflow-model";
import { parseComfyUIWorkflowJson } from "./comfyui-workflow-picker";

describe("ComfyUI workflow handoff", () => {
  test("parses API JSON, removes provider secrets, and counts node parameters", () => {
    const result = parseComfyUIWorkflowJson(JSON.stringify({
      "1": { class_type: "CLIPTextEncode", inputs: { text: "a rainy city", clip: ["2", 0] } },
      provider: { baseUrl: "https://comfy.invalid", authorization: "secret" },
    }));

    expect(JSON.parse(result.workflowJson)).toEqual({
      "1": { class_type: "CLIPTextEncode", inputs: { text: "a rainy city", clip: ["2", 0] } },
      provider: {},
    });
    expect(result.inputCount).toBe(2);
  });

  test("rejects non-JSON input and survives workflow persistence", () => {
    expect(() => parseComfyUIWorkflowJson("not-json")).toThrow("ComfyUI API JSON");

    const created = addWorkflowNode(createEmptyWorkflow(), "comfyui", { x: 80, y: 120 }, {
      content: {
        kind: "comfyui",
        workflowName: "人物海报",
        workflowSource: "imported",
        workflowJson: '{"1":{"inputs":{"text":"hero"}}}',
        inputCount: 1,
        outputKind: "image",
      },
    });
    const restored = parseWorkflow(serializeWorkflow(created.workflow));
    expect(restored?.nodes.find((node) => node.id === created.nodeId)?.content).toMatchObject({
      kind: "comfyui",
      workflowName: "人物海报",
      workflowJson: '{"1":{"inputs":{"text":"hero"}}}',
    });
  });
});
