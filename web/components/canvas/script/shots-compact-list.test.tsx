/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { ShotsCompactList } from "./shots-compact-list";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

const baseShot = { shotSize: "MS" as const, cameraAngle: "eye" as const, cameraMove: "static" as const, visual: "雨中对峙", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] };
const scene: SceneSection = {
  id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
  shots: [
    { ...baseShot, id: "sh1", number: 1 }, // 未生成
    { ...baseShot, id: "sh2", number: 2, firstFrameNodeId: "n_ff", dialogue: "别过来", }, // 就绪 + 缺配音
    { ...baseShot, id: "sh3", number: 3, firstFrameNodeId: "n_ff2", lastGenAssetIds: ["a1"], }, // 就绪（无 currentAssetIds 时不判过期）
  ],
};

const noop = () => undefined;
const props = {
  scenes: [scene],
  pending: {} as Record<string, "image" | "video">,
  shotMedia: () => [] as { nodeId: string; url?: string; kind: string; status: string }[],
  queueStatus: () => undefined,
  onJump: noop,
  onGenerateFirstFrame: noop,
  onDeleteShot: noop,
};

test("G9：单行镜序 + 状态徽章（未生成/就绪/缺配音）", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} />);
  assert.ok(html.includes('data-shot-compact="sh1"'));
  assert.ok(html.includes('data-compact-status="未生成"'));
  assert.ok(html.includes('data-compact-status="就绪"'));
  assert.ok(html.includes("缺配音"));
  assert.ok(html.includes("#2"));
  assert.ok(html.includes("中景"));
  assert.ok(html.includes("雨中对峙"));
});

test("G9：dangling 画面（有引用无缩略）→ 琥珀虚线边框占位", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} />);
  assert.ok(html.includes("border-amber-400/50"));
});

test("G9：引用过期（lastGenAssetIds ≠ 当前引用）→ 黄徽章", () => {
  const html = renderToStaticMarkup(
    <ShotsCompactList {...props} currentAssetIds={() => ["a2"]} />,
  );
  assert.ok(html.includes('data-compact-status="引用过期"'));
});

test("G9：生成中（pending）优先于未生成", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} pending={{ sh1: "image" }} />);
  assert.ok(html.includes('data-compact-status="生成中"'));
  assert.ok(!html.includes('data-compact-status="未生成"'));
});

test("键盘流：↑↓ 在行间移动焦点；焦点在行内按钮时归原生", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.assign(window.HTMLElement.prototype, { scrollIntoView: () => undefined }); // jsdom 未实现
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  try {
    await act(async () => { root.render(<ShotsCompactList {...props} />); });
    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-shot-compact]"));
    assert.equal(rows.length, 3);
    rows[0].focus();
    await act(async () => { key(rows[0], "ArrowDown"); });
    assert.equal(document.activeElement, rows[1]);
    await act(async () => { key(rows[1], "ArrowUp"); });
    assert.equal(document.activeElement, rows[0]);
    // 边界钳制：首行再 ↑ 保持原位
    await act(async () => { key(rows[0], "ArrowUp"); });
    assert.equal(document.activeElement, rows[0]);
    // 焦点在行内按钮时 ↑↓ 不劫持
    const btn = rows[2].querySelector<HTMLButtonElement>('button[aria-label="删除镜头"]')!;
    btn.focus();
    await act(async () => { key(btn, "ArrowDown"); });
    assert.equal(document.activeElement, btn);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});
