import { expect, test } from "vitest";

import { buildImageAssetWorkflow, IMAGE_ASSET_PRESETS } from "./image-asset-draft";

test("人物图片资产 preset 生成可直接使用的图片工作流", () => {
  const preset = IMAGE_ASSET_PRESETS.find((item) => item.id === "character-portrait");
  expect(preset).toBeDefined();

  const workflow = buildImageAssetWorkflow(preset!, "prj_test");
  const imageNodes = workflow.nodes.filter((node) => node.kind === "image");
  const promptNodes = imageNodes.filter((node) => node.content?.kind === "image" && Boolean(node.content.prompt));

  expect(workflow.projectId).toBe("prj_test");
  expect(imageNodes).toHaveLength(4);
  expect(promptNodes).toHaveLength(4);
  expect(workflow.nodes.find((node) => node.title === "人物设定（生图提示词）")?.content).toEqual({
    kind: "text",
    body: preset!.prompt,
  });
  expect(workflow.edges).toHaveLength(5);
});
