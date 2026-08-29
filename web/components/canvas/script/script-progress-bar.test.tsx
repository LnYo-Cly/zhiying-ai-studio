/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { ScriptProgressBar } from "./script-progress-bar";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const stats = { total: 6, images: 4, videos: 2, voices: 3, dialogue: 3, staleScenes: 1, missingAssets: 2 };
const noop = () => {};
const render = (patch: Partial<typeof stats> = {}) => (
  <ScriptProgressBar stats={{ ...stats, ...patch }} onJumpImages={noop} onJumpVoices={noop} onOpenFilm={noop} onPrepareAssets={noop} />
);

test("状态条：计数渲染 + 缺图引导段 + 待重拆；缺项数字弱化/达标 emerald", () => {
  const html = renderToStaticMarkup(render());
  assert.ok(html.includes(">6</b>"));
  assert.ok(html.includes("镜"));
  assert.ok(html.includes('data-progress-metric="images"'));
  assert.ok(html.includes("出视频"));
  assert.ok(html.includes("2 个资产缺图"));
  assert.ok(html.includes("去准备"));
  assert.ok(html.includes("1 场待重拆"));
  assert.ok(html.includes("text-accent-success"));
  assert.ok(html.includes("text-ink-floor"));
});

test("状态条：无镜头无缺图整条隐藏；无台词不渲染配音段", () => {
  assert.equal(renderToStaticMarkup(render({ total: 0, missingAssets: 0 })), "");
  assert.ok(!renderToStaticMarkup(render({ dialogue: 0 })).includes("配音"));
});

test("状态条：点击出图跳镜头、缺图段开资产准备", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const calls: string[] = [];
  const root = createRoot(container);
  await act(async () => {
    root.render(<ScriptProgressBar stats={stats} onJumpImages={() => calls.push("images")} onJumpVoices={() => calls.push("voices")} onOpenFilm={() => calls.push("film")} onPrepareAssets={() => calls.push("assets")} />);
  });
  await act(async () => { container.querySelector<HTMLButtonElement>('[data-progress-metric="images"]')?.click(); });
  await act(async () => { container.querySelector<HTMLButtonElement>('[data-progress-assets]')?.click(); });
  assert.deepEqual(calls, ["images", "assets"]);
  await act(async () => { root.unmount(); });
  container.remove();
});
