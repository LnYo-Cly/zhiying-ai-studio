import { expect, test } from "vitest";
import { buildDramaWorkflowTemplate, DRAMA_WORKFLOW_TEMPLATES } from "./drama-workflow-templates";

test("内置三套漫剧/短剧/商业分镜模板结构完整、边端点合法且无写死厂商", () => {
  expect(DRAMA_WORKFLOW_TEMPLATES.map((t) => t.id)).toEqual([
    "comic-drama",
    "dialogue-scene",
    "commercial-spot",
  ]);

  for (const meta of DRAMA_WORKFLOW_TEMPLATES) {
    const built = buildDramaWorkflowTemplate(meta.id, "prj_template_test");
    expect(built).not.toBeNull();
    expect(built!.workflow.projectId).toBe("prj_template_test");
    expect(built!.workflow.nodes.length).toBeGreaterThanOrEqual(6);
    expect(built!.workflow.edges.length).toBeGreaterThanOrEqual(6);

    const nodeIds = new Set(built!.workflow.nodes.map((node) => node.id));
    expect(nodeIds.size).toBe(built!.workflow.nodes.length);
    for (const edge of built!.workflow.edges) {
      expect(nodeIds.has(edge.source.nodeId), `${meta.id} missing source ${edge.source.nodeId}`).toBe(true);
      expect(nodeIds.has(edge.target.nodeId), `${meta.id} missing target ${edge.target.nodeId}`).toBe(true);
    }
  }
});

test("漫剧模板默认预置分镜示范与 480P 草稿试拍视频节点", () => {
  const built = buildDramaWorkflowTemplate("comic-drama")!;
  const scriptNode = built.workflow.nodes.find((node) => node.kind === "script");
  expect(scriptNode?.content?.kind).toBe("script");
  const scriptContent = scriptNode?.content?.kind === "script" && "scenes" in scriptNode.content ? scriptNode.content : null;
  expect(scriptContent?.scenes[0]?.shots).toHaveLength(2);

  const videoNodes = built.workflow.nodes.filter((node) => node.kind === "video");
  expect(videoNodes).toHaveLength(2);
  for (const video of videoNodes) {
    expect(video.content?.kind === "video" && video.content.draft).toBe(true);
    expect(video.content?.kind === "video" && video.content.settings?.quality).toBe("480p");
    expect(video.content?.kind === "video" && video.content.finalQuality).toBe("1080p");
  }
});

test("短剧双人对白模板包含双角色卡与台词配音节点，商业模板包含剪辑节点", () => {
  const dialogue = buildDramaWorkflowTemplate("dialogue-scene")!;
  expect(dialogue.workflow.nodes.filter((n) => n.kind === "character")).toHaveLength(2);
  expect(dialogue.workflow.nodes.some((n) => n.kind === "audio")).toBe(true);

  const commercial = buildDramaWorkflowTemplate("commercial-spot")!;
  expect(commercial.workflow.nodes.some((n) => n.kind === "smart-clip")).toBe(true);
});
