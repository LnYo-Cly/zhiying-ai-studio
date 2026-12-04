/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test, vi } from "vitest";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { ShotRefsBlock } from "./shot-refs-block";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount(ui: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const scene: SceneSection = { id: "sc1", heading: "场一", synopsis: "", body: "", characterRefs: [], shots: [] };
const shot: StoryboardShot = {
  id: "sh1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual: "天台对峙", dialogue: "", sfx: "", durationSeconds: 5,
  characterRefs: ["c1", "c2"],
  compositionRefNodeIds: ["img1", "img2"],
};

describe("ShotRefsBlock: 首参考权重徽标与多参考排序持久化", () => {
  test("角色与构图芯片均展示 #1 首参考 / #2 徽标，快捷排序通过 onPatch 持久化", () => {
    const onPatch = vi.fn();
    const host = mount(
      <ShotRefsBlock
        shot={shot}
        scene={scene}
        characterOptions={[{ id: "c1", label: "林晚" }, { id: "c2", label: "陈默" }]}
        compositionImages={[
          { id: "img1", label: "俯拍机位", url: "https://cdn/1.png", hasAsset: true },
          { id: "img2", label: "逆光构图", url: "https://cdn/2.png", hasAsset: true },
        ]}
        directorCaptures={[]}
        onPatch={onPatch}
      />,
    );

    const charGroup = host.querySelector('[data-shot-ref-group="characters"]')!;
    const charBadges = [...charGroup.querySelectorAll("[data-ref-rank-badge]")].map((el) => el.textContent?.trim());
    assert.deepEqual(charBadges, ["#1 首参考", "#2"]);

    act(() => {
      charGroup.querySelector<HTMLButtonElement>('[data-ref-move-front="c2"]')!.click();
    });
    assert.deepEqual(onPatch.mock.calls[0][0], { characterRefs: ["c2", "c1"] });

    const compGroup = host.querySelector('[data-shot-ref-group="compositions"]')!;
    const compBadges = [...compGroup.querySelectorAll("[data-ref-rank-badge]")].map((el) => el.textContent?.trim());
    assert.deepEqual(compBadges, ["#1 首参考", "#2"]);

    act(() => {
      compGroup.querySelector<HTMLButtonElement>('[data-ref-move-front="img2"]')!.click();
    });
    assert.deepEqual(onPatch.mock.calls[1][0], { compositionRefNodeIds: ["img2", "img1"] });
  });

  test("传入自定义 onReorder 回调时按组派发重排结果", () => {
    const onReorder = vi.fn();
    const host = mount(
      <ShotRefsBlock
        shot={shot}
        scene={scene}
        characterOptions={[{ id: "c1", label: "林晚" }, { id: "c2", label: "陈默" }]}
        compositionImages={[]}
        directorCaptures={[]}
        onPatch={vi.fn()}
        onReorder={onReorder}
      />,
    );

    act(() => {
      host.querySelector<HTMLButtonElement>('[data-ref-move-right="c1"]')!.click();
    });
    assert.deepEqual(onReorder.mock.calls[0], ["characters", ["c2", "c1"]]);
  });
});
