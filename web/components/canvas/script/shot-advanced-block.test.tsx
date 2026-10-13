/** @vitest-environment jsdom */

/**
 * 高级区下拉显示中文标签：Base UI Select.Value 默认渲染原值（items 未挂载
 * 时查不到 label），三个下拉必须显式映射（与卡上镜行同一修法）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";
import { ShotAdvancedBlock } from "./shot-advanced-block";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

test("焦距/机位/衔接下拉显示中文标签", async () => {
  const shot = {
    id: "sh_1", number: 1, shotSize: "MS", cameraAngle: "low", cameraMove: "static",
    visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
    focalLength: 85, continuityFromPrev: "dissolve",
  } as StoryboardShot;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<ShotAdvancedBlock shot={shot} onPatch={() => {}} />);
  });
  hosts.push({ host, root });
  assert.ok(host.querySelector('[aria-label="镜头 1 焦距"]')?.textContent?.includes("85mm"));
  assert.ok(host.querySelector('[aria-label="镜头 1 机位"]')?.textContent?.includes("仰拍"));
  assert.ok(host.textContent?.includes("叠化"), "衔接应显示中文");
});
