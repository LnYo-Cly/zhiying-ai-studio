/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ScriptPresetDialog } from "./script-preset-dialog";
import { SCRIPT_PRESET_TOP8 } from "@/lib/zhiying/script-presets";
import { SCRIPT_DOC_SECTIONS } from "@/lib/zhiying/script-doc";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Array<{ root: Root; container: HTMLElement }> = [];

afterEach(async () => {
  while (roots.length) {
    const { root, container } = roots.pop()!;
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

function mount(onSubmit: (prompt: string) => void) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  return { root };
}

test("剧本设定器：渲染 Top8 预设 + 参数表 + 确认组装 prompt 发出", async () => {
  const prompts: string[] = [];
  const { root } = mount((prompt) => prompts.push(prompt));
  await act(async () => {
    root.render(<ScriptPresetDialog open onOpenChange={() => {}} onSubmit={(prompt) => prompts.push(prompt)} />);
  });

  // Dialog portal 到 document.body
  const options = document.body.querySelectorAll("[data-preset-option]");
  assert.equal(options.length, SCRIPT_PRESET_TOP8.length);
  // 参数表六字段（五文本 + 集数）
  for (const label of ["目标受众", "角色设定", "时代背景", "核心看点", "画风", "集数"]) {
    assert.ok(document.body.textContent?.includes(label), `缺参数字段：${label}`);
  }

  // 选「重生复仇爽剧」+ 融合「都市怪谈悬疑」→ 确认
  await act(async () => { document.body.querySelector<HTMLButtonElement>('[data-preset-option="chongsheng-fuchou"]')?.click(); });
  await act(async () => { document.body.querySelector<HTMLButtonElement>('[data-fusion-option="dushi-guaitan"]')?.click(); });
  await act(async () => { document.body.querySelector<HTMLButtonElement>("[data-preset-confirm]")?.click(); });

  assert.equal(prompts.length, 1);
  const prompt = prompts[0];
  assert.ok(prompt.includes("题材：重生复仇爽剧"));
  assert.ok(prompt.includes("融合题材：都市怪谈悬疑"));
  for (const section of SCRIPT_DOC_SECTIONS) assert.ok(prompt.includes(`## ${section}`), `prompt 缺分节 ${section}`);
});

test("剧本设定器：默认选中首个预设，不带融合行", async () => {
  const prompts: string[] = [];
  const { root } = mount((prompt) => prompts.push(prompt));
  await act(async () => {
    root.render(<ScriptPresetDialog open onOpenChange={() => {}} onSubmit={(prompt) => prompts.push(prompt)} />);
  });
  await act(async () => { document.body.querySelector<HTMLButtonElement>("[data-preset-confirm]")?.click(); });
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].includes(`题材：${SCRIPT_PRESET_TOP8[0].title}`));
  assert.ok(!prompts[0].includes("融合题材"));
});
