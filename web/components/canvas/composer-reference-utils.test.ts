import { expect, test } from "vitest";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, getPreviewUrl, withMaterialSummary } from "./composer-reference-utils";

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

test("withMaterialSummary prepends one-line type+title summaries ahead of the prompt", () => {
  const references = [
    { referenceId: "edge:e1", sourceNodeId: "node_img", sourceNodeKind: "image" as const, slot: "reference" as const, ordinal: 1, sourceTitle: "林晚定妆照" },
    { referenceId: "edge:e2", sourceNodeId: "node_txt", sourceNodeKind: "text" as const, slot: "text" as const, ordinal: 2, sourceTitle: "雨夜分镜" },
    // 同一源节点的第二条边不重复入摘要。
    { referenceId: "edge:e3", sourceNodeId: "node_img", sourceNodeKind: "image" as const, slot: "first-frame" as const, ordinal: 3, sourceTitle: "林晚定妆照" },
  ];
  const prompt = withMaterialSummary("女主角回头", references);
  expect(prompt).toBe("素材：图片「林晚定妆照」、文本「雨夜分镜」\n女主角回头");
});

test("withMaterialSummary leaves prompts untouched when there are no incoming references", () => {
  expect(withMaterialSummary("独行场景", [])).toBe("独行场景");
  expect(withMaterialSummary(undefined, [])).toBeUndefined();
  const withRefs = [{ referenceId: "e", sourceNodeId: "n", sourceNodeKind: "image" as const, slot: "reference" as const, ordinal: 1, sourceTitle: "剧照" }];
  expect(withMaterialSummary("", withRefs)).toBe("素材：图片「剧照」");
});

test("withMaterialSummary appends 素材职责 note to the referenced entry", () => {
  const prompt = withMaterialSummary("女主角回头", [
    { sourceNodeId: "node_img", sourceNodeKind: "image" as const, sourceTitle: "林晚定妆照", note: "定义面部特征" },
    { sourceNodeId: "node_img2", sourceNodeKind: "image" as const, sourceTitle: "客厅" },
  ]);
  expect(prompt).toBe("素材：图片「林晚定妆照」（定义面部特征）、图片「客厅」\n女主角回头");
});

test("文本引用内联正文：素材行保住「类型+标题」再带正文", () => {
  const prompt = withMaterialSummary("生成一张图片", [
    { sourceNodeId: "node_txt", sourceNodeKind: "text" as const, sourceTitle: "机器人雨夜漫步", textPreview: "暴雨夜，一台旧机器人在霓虹街头缓慢行走，积水里倒映着招牌。" },
  ]);
  expect(prompt).toBe("素材：文本「机器人雨夜漫步」：暴雨夜，一台旧机器人在霓虹街头缓慢行走，积水里倒映着招牌。\n生成一张图片");
});

test("文本引用正文超过 1200 字截断并标记", () => {
  const prompt = withMaterialSummary("画", [
    { sourceNodeId: "node_txt", sourceNodeKind: "text" as const, sourceTitle: "长文", textPreview: "雨".repeat(1300) },
  ]);
  expect(prompt).toBe(`素材：文本「长文」：${"雨".repeat(1200)}…（已截断）\n画`);
});

test("文本引用空/空白正文回退标题行，不产出空条目", () => {
  const prompt = withMaterialSummary("画", [
    { sourceNodeId: "node_blank", sourceNodeKind: "text" as const, sourceTitle: "空白文本", textPreview: "  \n\t " },
  ]);
  expect(prompt).toBe("素材：文本「空白文本」\n画");
});

test("文本节点正文经引用卡链路进入素材摘要（不再只剩标题）", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 400, y: 0 });
  const imageId = created.nodeId as WorkflowNodeId;
  const upstream = addWorkflowNode(created.workflow, "text", { x: 0, y: 0 });
  const textId = upstream.nodeId as WorkflowNodeId;
  const narrative = `机器人雨夜漫步。${"雨".repeat(360)}`;
  const workflow = connectWorkflowNodes(upstream.workflow, textId, imageId, "reference").workflow;
  const nodes = workflow.nodes.map((node) => node.id === textId
    ? { ...node, title: "文本节点1 · 生成", content: { kind: "text" as const, body: narrative } }
    : node);
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const cards = getIncomingComposerReferences(nodes.find((node) => node.id === imageId)!, workflow.edges, nodeMap);
  expect(cards[0]?.textPreview).toBe(narrative);
  const prompt = withMaterialSummary("@文本1 生成一张图片", cards);
  expect(prompt).toContain("素材：文本「文本节点1 · 生成」：机器人雨夜漫步。");
  expect(prompt?.endsWith("@文本1 生成一张图片")).toBe(true);
});

test("getIncomingComposerReferences re-attaches persisted 职责 note onto the card", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const videoId = created.nodeId as WorkflowNodeId;
  const upstream = addWorkflowNode(created.workflow, "image", { x: -400, y: 0 });
  const imageId = upstream.nodeId as WorkflowNodeId;
  const workflow = {
    ...connectWorkflowNodes(upstream.workflow, imageId, videoId, "reference").workflow,
    nodes: upstream.workflow.nodes.map((node) => node.id === videoId
      ? {
          ...node,
          content: {
            kind: "video" as const,
            videoUrl: "https://cdn.example/v.mp4",
            references: [{ role: "reference" as const, nodeId: imageId, note: "定义身材比例" }],
          },
        }
      : node),
  };
  const nodeMap = new Map(workflow.nodes.map((node) => [node.id, node]));
  const video = workflow.nodes.find((node) => node.id === videoId)!;
  const cards = getIncomingComposerReferences(video, workflow.edges, nodeMap);
  expect(cards).toHaveLength(1);
  expect(cards[0]?.note).toBe("定义身材比例");
});

test("skill 引用：卡片摘要与素材行均含快照正文", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 400, y: 0 });
  const textId = created.nodeId as WorkflowNodeId;
  const upstream = addWorkflowNode(created.workflow, "skill", { x: 0, y: 0 });
  const skillId = upstream.nodeId as WorkflowNodeId;
  const workflow = connectWorkflowNodes(upstream.workflow, skillId, textId, "reference").workflow;
  const nodes = workflow.nodes.map((node) => node.id === skillId
    ? {
        ...node,
        content: {
          kind: "skill" as const,
          data: { skillId: "s1", name: "拉片", description: "用三幕式拆解", template: "按开端/对抗/结局输出", tags: ["剧作"] },
        },
      }
    : node);
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const text = nodes.find((node) => node.id === textId)!;
  const cards = getIncomingComposerReferences(text, workflow.edges, nodeMap);
  expect(cards).toHaveLength(1);
  expect(cards[0]?.textPreview).toContain("技能：拉片");
  expect(cards[0]?.textPreview).toContain("用三幕式拆解");
  const prompt = withMaterialSummary("画画", cards);
  expect(prompt).toContain("技能：拉片");
  expect(prompt).toContain("按开端/对抗/结局输出");
});
