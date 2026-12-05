import { describe, expect, test } from "vitest";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, serializeWorkflow } from "./workflow-model";
import { createDefaultWorldbook } from "./worldbook-model";
import {
  isPortableWorkflowFilename,
  PORTABLE_WORKFLOW_FORMAT,
  PORTABLE_WORKFLOW_VERSION,
  parsePortableWorkflow,
  portableWorkflowFilename,
  serializePortableWorkflow,
} from "./workflow-portable-io";

function buildSampleWorkflow() {
  let wf = { ...createEmptyWorkflow(), projectId: "proj_origin", title: "雨夜追逐短剧" };
  const a = addWorkflowNode(wf, "text", { x: 100, y: 120 }, { title: "开场剧本", status: "generating" });
  wf = a.workflow;
  const b = addWorkflowNode(wf, "image", { x: 460, y: 120 }, { title: "首帧画面", status: "active" });
  wf = b.workflow;
  if (a.nodeId && b.nodeId) {
    wf = connectWorkflowNodes(wf, a.nodeId, b.nodeId, "reference").workflow;
  }
  return wf;
}

describe("workflow-portable-io", () => {
  test("serializes and parses portable bundle with worldbook and rebinds projectId", () => {
    const wf = buildSampleWorkflow();
    const wb = createDefaultWorldbook("proj_origin");
    const fixedNow = new Date("2026-12-04T12:00:00.000Z");

    const json = serializePortableWorkflow(wf, wb, fixedNow);
    const raw = JSON.parse(json) as Record<string, unknown>;
    expect(raw.format).toBe(PORTABLE_WORKFLOW_FORMAT);
    expect(raw.version).toBe(PORTABLE_WORKFLOW_VERSION);
    expect(raw.exportedAt).toBe("2026-12-04T12:00:00.000Z");

    const imported = parsePortableWorkflow(json, "proj_target", fixedNow);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.sourceFormat).toBe("bundle");
    expect(imported.workflow.projectId).toBe("proj_target");
    expect(imported.workflow.title).toBe("雨夜追逐短剧");
    expect(imported.workflow.nodes).toHaveLength(2);
    expect(imported.workflow.edges).toHaveLength(1);
    // Transient "generating" state must reset to "default" on portable round-trip
    expect(imported.workflow.nodes.find((n) => n.title === "开场剧本")?.status).toBe("default");
    expect(imported.worldbook?.projectId).toBe("proj_target");
    expect(imported.worldbook?.entries).toHaveLength(wb.entries.length);
  });

  test("imports legacy bare WorkflowDocument JSON seamlessly", () => {
    const wf = buildSampleWorkflow();
    const legacyJson = `\ufeff${serializeWorkflow(wf)}`;

    const imported = parsePortableWorkflow(legacyJson, "proj_new");
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.sourceFormat).toBe("legacy-workflow");
    expect(imported.workflow.projectId).toBe("proj_new");
    expect(imported.workflow.nodes).toHaveLength(2);
    expect(imported.workflow.nodes[0]?.status).toBe("default");
    expect(imported.worldbook).toBeUndefined();
  });

  test("rejects empty, malformed, unsupported version, or broken payloads cleanly", () => {
    expect(parsePortableWorkflow("   ", "p").ok).toBe(false);
    expect(parsePortableWorkflow("{bad json", "p").ok).toBe(false);
    expect(parsePortableWorkflow("[]", "p").ok).toBe(false);
    expect(parsePortableWorkflow(JSON.stringify({ format: PORTABLE_WORKFLOW_FORMAT, version: 99, workflow: {} }), "p").ok).toBe(false);
    expect(parsePortableWorkflow(JSON.stringify({ format: PORTABLE_WORKFLOW_FORMAT, version: 1, workflow: { bad: true } }), "p").ok).toBe(false);
    expect(parsePortableWorkflow(JSON.stringify({ hello: "world" }), "p").ok).toBe(false);
  });

  test("builds sanitized .zhiying.json filename and detects bundle filenames", () => {
    expect(portableWorkflowFilename("赛博雨夜: Ep.1 / 试拍")).toBe("赛博雨夜- Ep.1 - 试拍.zhiying.json");
    expect(portableWorkflowFilename("   ")).toBe("zhiying-workflow.zhiying.json");
    expect(isPortableWorkflowFilename("demo.zhiying.json")).toBe(true);
    expect(isPortableWorkflowFilename("DEMO.ZHIYING.JSON")).toBe(true);
    expect(isPortableWorkflowFilename("scene.png")).toBe(false);
    expect(isPortableWorkflowFilename("plain.json")).toBe(false);
  });
});
