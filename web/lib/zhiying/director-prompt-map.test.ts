import assert from "node:assert/strict";
import { test } from "vitest";

import {
  buildDirectorPromptContext,
  buildDirectorPromptPrefix,
  withDirectorPromptPrefix,
} from "./director-prompt-map";
import type { DirectorProjectSnapshot } from "./workflow-types";

function makeSnapshot(overrides: Record<string, unknown> = {}): DirectorProjectSnapshot {
  return {
    format: "3d-director-desk-project",
    schemaVersion: 1,
    exportedAt: "2026-08-24T00:00:00.000Z",
    project: {
      version: 1,
      scene: { backgroundColor: "#000" },
      assets: [],
      activeCameraId: "cam_1",
      objects: [
        {
          id: "char_1",
          name: "阿翎",
          kind: "character",
          visible: true,
          transform: { position: [-1.2, 0, 5.5], rotation: [0, 0, 0], scale: [1, 1, 1] },
        },
        {
          id: "prop_1",
          name: "木箱",
          kind: "prop",
          visible: true,
          geometryType: "box",
          transform: { position: [1.5, 0, 5.6], rotation: [0, 0, 0], scale: [1, 1, 1] },
        },
        {
          id: "cam_obj",
          name: "机位01",
          kind: "camera",
          visible: true,
          linkedCameraId: "cam_1",
          transform: { position: [0, 2, 8], rotation: [0, 0, 0], scale: [1, 1, 1] },
        },
      ],
      cameras: [
        {
          id: "cam_1",
          name: "机位01",
          fov: 50,
          transform: { position: [0, 2, 8], rotation: [0, 0, 0], scale: [1, 1, 1] },
          target: [0, 1, 0],
          motionPath: { duration: 6, keyframes: [{ id: "k1" }, { id: "k2" }] },
        },
        {
          id: "cam_2",
          name: "机位02",
          fov: 35,
          transform: { position: [3, 3, 6], rotation: [0, 0, 0], scale: [1, 1, 1] },
          target: [0, 1, 0],
          motionPath: { duration: 4, keyframes: [] },
        },
      ],
      panoramaAssetId: null,
      ...overrides,
    },
  };
}

test("buildDirectorPromptContext maps objects to 主体N tokens with kind labels", () => {
  const context = buildDirectorPromptContext(makeSnapshot());
  assert.ok(context);
  assert.equal(context.subjects.length, 2);
  assert.equal(context.subjects[0].token, "主体1");
  assert.equal(context.subjects[0].name, "阿翎");
  assert.equal(context.subjects[0].kindLabel, "人物");
  assert.equal(context.subjects[1].kindLabel, "基础几何体·立方体");
});

test("subjects carry spatial relations relative to the active camera", () => {
  const context = buildDirectorPromptContext(makeSnapshot())!;
  // 阿翎 sits at (-1.2, 0, 5.5); camera at (0,2,8) looking toward origin
  // → subject is in front of the camera (between camera and target).
  assert.match(context.subjects[0].relation ?? "", /前方/);
  assert.match(context.subjects[0].relation ?? "", /\d+\.\dm/);
  // 木箱 on +x is on the opposite horizontal side.
  assert.match(context.subjects[1].relation ?? "", /偏/);
});

test("prefix includes camera and storyboard order", () => {
  const prefix = buildDirectorPromptPrefix(makeSnapshot())!;
  assert.match(prefix, /^【3D-BOX预演】/);
  assert.match(prefix, /主体1=阿翎（人物/);
  assert.match(prefix, /机位：机位01（FOV 50°）/);
  assert.match(prefix, /镜1 机位01 6\.0s/);
  assert.match(prefix, /镜2 机位02 4\.0s/);
  assert.match(prefix, /2个运镜点/);
});

test("camera-kind objects are never treated as subjects", () => {
  const context = buildDirectorPromptContext(makeSnapshot())!;
  assert.ok(context.subjects.every((subject) => subject.kindLabel !== "道具" || subject.name !== "机位01"));
  assert.ok(!context.subjects.some((subject) => subject.name === "机位01"));
});

test("returns null when the snapshot has no usable project data", () => {
  assert.equal(buildDirectorPromptContext(null), null);
  assert.equal(buildDirectorPromptContext(undefined), null);
  assert.equal(buildDirectorPromptPrefix(makeSnapshot({ objects: [], cameras: [] })), null);
});

test("withDirectorPromptPrefix prepends without clobbering existing prompts", () => {
  const combined = withDirectorPromptPrefix("一只猫", makeSnapshot());
  assert.ok(combined?.startsWith("【3D-BOX预演】"));
  assert.ok(combined?.endsWith("一只猫"));
  assert.equal(withDirectorPromptPrefix("一只猫", null), "一只猫");
});
