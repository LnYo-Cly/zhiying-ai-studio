import { expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { getPreviewUrl } from "./composer-reference-utils";

test("selected image previews keep raw asset slot indexes across failed slots", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = created.workflow.nodes.find((item) => item.id === created.nodeId)!;
  const withAssets = {
    ...node,
    content: {
      kind: "image" as const,
      url: "https://cdn.example/primary.png",
      selectedIndex: 1,
      urls: [
        { url: "", status: "error" as const, errorDetails: "生成失败" },
        { url: "https://cdn.example/selected.png", status: "success" as const },
      ],
    },
  };

  expect(getPreviewUrl(withAssets)).toBe("https://cdn.example/selected.png");
});
