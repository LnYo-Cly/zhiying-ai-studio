import { describe, expect, it } from "vitest";
import {
  buildDirectorAgentPrompt,
  buildDirectorSceneContext,
  parseDirectorOpsText,
  readDirectorOpsReceipt,
} from "./director-agent-ops";

describe("parseDirectorOpsText", () => {
  it("parses a bare ops payload", () => {
    const result = parseDirectorOpsText('{"ops":[{"type":"setActiveCamera","id":"cam_1"}]}');
    expect(result).toEqual({ ok: true, ops: [{ type: "setActiveCamera", id: "cam_1" }] });
  });

  it("strips markdown fences and surrounding prose", () => {
    const fenced = parseDirectorOpsText('好的：\n```json\n{"ops": []}\n```\n完成');
    expect(fenced).toEqual({ ok: true, ops: [] });
    const wrapped = parseDirectorOpsText('结果如下 {"ops": [{"type":"selectObject","id":null}]} 已生成');
    expect(wrapped).toMatchObject({ ok: true });
  });

  it("rejects text without a JSON object or with invalid JSON", () => {
    expect(parseDirectorOpsText("没有任何 JSON")).toMatchObject({ ok: false });
    expect(parseDirectorOpsText("{oops json")).toMatchObject({ ok: false });
    expect(parseDirectorOpsText("")).toMatchObject({ ok: false });
  });

  it("rejects payloads without an ops array", () => {
    expect(parseDirectorOpsText('{"result":[]}')).toMatchObject({ ok: false });
    expect(parseDirectorOpsText('{"ops":"not-array"}')).toMatchObject({ ok: false });
  });

  it("rejects unknown op types and missing required fields", () => {
    expect(parseDirectorOpsText('{"ops":[{"type":"explodeScene"}]}')).toMatchObject({ ok: false });
    expect(parseDirectorOpsText('{"ops":[{"type":"updateObject"}]}')).toMatchObject({ ok: false });
    expect(parseDirectorOpsText('{"ops":[{"type":"addObject","object":{"kind":"prop"}}]}')).toMatchObject({ ok: false });
    expect(parseDirectorOpsText('{"ops":[{"type":"addObject","object":{"kind":"model"}}]}')).toMatchObject({ ok: false });
  });

  it("accepts every supported op type in one batch", () => {
    const ops = [
      { type: "addObject", object: { kind: "character", name: "主角", transform: { position: [0, 0, 0] } } },
      { type: "addObject", object: { kind: "prop", geometryType: "box" } },
      { type: "addObject", object: { kind: "model", assetId: "asset_1" } },
      { type: "updateObject", id: "obj_1", patch: { name: "改名", visible: false } },
      { type: "removeObject", id: "obj_2" },
      { type: "addCamera", camera: { name: "特写", fov: 35, position: [0, 1, 2], target: [0, 0, 0] } },
      { type: "addCamera" },
      { type: "updateCamera", id: "cam_1", patch: { fov: 50, targetMode: "manual" } },
      { type: "removeCamera", id: "cam_2" },
      { type: "setActiveCamera", id: "cam_1" },
      { type: "selectObject", id: null },
    ];
    expect(parseDirectorOpsText(JSON.stringify({ ops }))).toEqual({ ok: true, ops });
  });

  it("rejects oversized batches", () => {
    const ops = Array.from({ length: 65 }, () => ({ type: "selectObject", id: null }));
    expect(parseDirectorOpsText(JSON.stringify({ ops }))).toMatchObject({ ok: false });
  });
});

describe("buildDirectorSceneContext", () => {
  it("slims a project.get snapshot envelope", () => {
    const context = buildDirectorSceneContext({
      protocolVersion: 1,
      project: {
        activeCameraId: "cam_1",
        objects: [
          { id: "obj_1", name: "主角", kind: "character", visible: true, locked: false, transform: { position: [0, 0, 0] }, motionPath: { keyframes: [] } },
          { id: "obj_2", name: "镜头对象", kind: "camera", linkedCameraId: "cam_1" },
        ],
        cameras: [
          { id: "cam_1", name: "主镜头", fov: 50, transform: { position: [0, 1, 6] }, target: [0, 0, 0], targetObjectId: "obj_1", motionPath: {} },
        ],
        assets: [
          { id: "asset_1", name: "人物模型", fileName: "person.glb", sourceType: "model", kind: "character" },
          { id: "asset_2", name: "全景图", sourceType: "model", kind: "panorama" },
          { id: "asset_3", name: "图片", sourceType: "image" },
        ],
      },
    });

    expect(context.activeCameraId).toBe("cam_1");
    expect(context.objects).toEqual([
      { id: "obj_1", name: "主角", kind: "character", visible: true, locked: false, transform: { position: [0, 0, 0] } },
      { id: "obj_2", name: "镜头对象", kind: "camera", visible: undefined, locked: undefined, transform: undefined },
    ]);
    expect(context.cameras).toEqual([
      { id: "cam_1", name: "主镜头", fov: 50, transform: { position: [0, 1, 6] }, target: [0, 0, 0], targetObjectId: "obj_1" },
    ]);
    // 只保留可实例化的模型资产，剔除 panorama/非模型条目
    expect(context.modelAssets).toEqual([{ id: "asset_1", name: "人物模型", fileName: "person.glb" }]);
  });

  it("tolerates malformed input", () => {
    expect(buildDirectorSceneContext(null)).toEqual({ activeCameraId: null, objects: [], cameras: [], modelAssets: [] });
    expect(buildDirectorSceneContext({ project: "bad" }).objects).toEqual([]);
  });
});

describe("buildDirectorAgentPrompt", () => {
  it("embeds the output contract, scene, selection and user text", () => {
    const prompt = buildDirectorAgentPrompt({
      text: " 给主角加一个特写镜头 ",
      scene: { activeCameraId: "cam_1", objects: [], cameras: [], modelAssets: [] },
      selectionContext: { selectedObjectId: "obj_1" },
    });

    expect(prompt).toContain('"ops"');
    expect(prompt).toContain('"type":"addCamera"');
    expect(prompt).toContain('"activeCameraId":"cam_1"');
    expect(prompt).toContain('"selectedObjectId":"obj_1"');
    expect(prompt).toContain("给主角加一个特写镜头");
  });
});

describe("readDirectorOpsReceipt", () => {
  it("reads a success receipt", () => {
    expect(readDirectorOpsReceipt({ action: "ops.apply", ok: true, data: { applied: 3 } })).toEqual({
      ok: true,
      applied: 3,
      errors: [],
    });
  });

  it("reads an invalid-ops receipt with indexed issues", () => {
    expect(readDirectorOpsReceipt({
      action: "ops.apply",
      ok: false,
      error: {
        code: "invalid-ops",
        message: "removeCamera 镜头不存在",
        issues: [{ index: 1, message: "removeCamera 镜头不存在：ghost" }],
      },
    })).toEqual({
      ok: false,
      applied: 0,
      errors: [{ index: 1, message: "removeCamera 镜头不存在：ghost" }],
      message: "removeCamera 镜头不存在",
    });
  });

  it("returns null for other actions and a safe receipt for malformed payloads", () => {
    expect(readDirectorOpsReceipt({ action: "project.get", ok: true, data: {} })).toBeNull();
    expect(readDirectorOpsReceipt(null)).toBeNull();
    expect(readDirectorOpsReceipt({ action: "ops.apply" })).toMatchObject({ ok: false, applied: 0 });
  });
});
