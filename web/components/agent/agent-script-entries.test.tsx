/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { AgentScriptEntries } from "./agent-script-entries";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Array<{ root: Root; container: HTMLElement }> = [];

afterEach(async () => {
  while (roots.length) {
    const { root, container } = roots.pop()!;
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("Agent 坞空态剧本入口：渲染「爆款预设」+「上传故事」两张卡", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => { root.render(<AgentScriptEntries onSubmit={() => {}} />); });
  assert.ok(container.querySelector('[data-agent-script-entries]'));
  assert.ok(container.textContent?.includes("从爆款预设开始剧本原创"));
  assert.ok(container.textContent?.includes("上传故事来改编"));
});

test("点「爆款预设」卡 → 设定器 Dialog 打开（Top8 选项就位）", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => { root.render(<AgentScriptEntries onSubmit={() => {}} />); });
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("从爆款预设开始剧本原创"))?.click();
  });
  // Dialog portal 到 body
  assert.ok(document.body.querySelectorAll("[data-preset-option]").length === 8);
});
