/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test, vi } from "vitest";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { createSceneClearUndo, createShotDeleteUndo, restoreShotUndo } from "./script-undo";
import { ShotUndoBanner } from "./shot-undo-banner";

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

const shot = (id: string, number: number, visual: string): StoryboardShot => ({
  id, number, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual, dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
});

const sampleContent: ScriptNodeContentV2 = {
  kind: "script",
  scenes: [{
    id: "sc_1", heading: "场一", synopsis: "", body: "", characterRefs: [],
    shots: [shot("sh_1", 1, "雨夜天台"), shot("sh_2", 2, "转身特写"), shot("sh_3", 3, "远处霓虹")],
  }],
};

describe("script-undo 纯逻辑", () => {
  test("删除单镜后精确插回原索引并保留期间对其他镜头的编辑", () => {
    const del = createShotDeleteUndo(sampleContent, "sc_1", "sh_2")!;
    assert.equal(del.record.label, "已删除镜头 #2");
    assert.deepEqual(del.next.scenes[0].shots.map((s) => [s.id, s.number]), [["sh_1", 1], ["sh_3", 2]]);

    // 期间编辑了 sh_3 的画面描述，撤销 sh_2 时 sh_3 的修改保留且 sh_2 回到 index 1
    const editedAfterDelete: ScriptNodeContentV2 = {
      ...del.next,
      scenes: del.next.scenes.map((sc) => ({
        ...sc,
        shots: sc.shots.map((s) => (s.id === "sh_3" ? { ...s, visual: "新改霓虹" } : s)),
      })),
    };
    const restored = restoreShotUndo(editedAfterDelete, del.record);
    assert.deepEqual(restored.scenes[0].shots.map((s) => [s.id, s.number, s.visual]), [
      ["sh_1", 1, "雨夜天台"],
      ["sh_2", 2, "转身特写"],
      ["sh_3", 3, "新改霓虹"],
    ]);
  });

  test("清空整场镜头后撤销回退完整快照", () => {
    const cleared = createSceneClearUndo(sampleContent, "sc_1")!;
    assert.equal(cleared.next.scenes[0].shots.length, 0);
    const restored = restoreShotUndo(cleared.next, cleared.record);
    assert.equal(restored.scenes[0].shots.length, 3);
  });
});

describe("ShotUndoBanner", () => {
  test("展示删镜信息、一键点击撤销与 Ctrl/Cmd+Z 快捷键（输入框聚焦时不劫持）", () => {
    const del = createShotDeleteUndo(sampleContent, "sc_1", "sh_2")!;
    const onUndo = vi.fn();
    const onDismiss = vi.fn();
    const host = mount(
      <div>
        <input data-test-input />
        <ShotUndoBanner record={del.record} onUndo={onUndo} onDismiss={onDismiss} autoHideMs={0} />
      </div>,
    );

    assert.ok(host.textContent?.includes("已删除镜头 #2"));
    assert.ok(host.textContent?.includes("转身特写"));

    // 点击撤销按钮
    act(() => { host.querySelector<HTMLButtonElement>("[data-shot-undo-action]")!.click(); });
    assert.equal(onUndo.mock.calls.length, 1);

    // 焦点不在输入框 → Ctrl+Z 触发撤销
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    assert.equal(onUndo.mock.calls.length, 2);

    // 焦点在输入框 → Ctrl+Z 交给原生编辑，不劫持
    const input = host.querySelector<HTMLInputElement>("[data-test-input]")!;
    input.focus();
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    assert.equal(onUndo.mock.calls.length, 2);

    // 关闭按钮触发 onDismiss
    act(() => { host.querySelector<HTMLButtonElement>("[data-shot-undo-dismiss]")!.click(); });
    assert.equal(onDismiss.mock.calls.length, 1);
  });
});
