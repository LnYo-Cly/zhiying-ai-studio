/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { AgentPanel } from "./agent-panel";
import type { AgentMentionItem } from "./agent-panel-types";
import { directorPersonaById } from "@/lib/zhiying/director-persona";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.localStorage.clear();
});

const mentionItems: AgentMentionItem[] = [
  { id: "s1", label: "短剧剧本 v1", kind: "剧本" },
  { id: "n1", label: "视频节点 1", kind: "视频" },
];

async function render(onSubmit = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <AgentPanel
        messages={[]}
        preview={null}
        canUndo={false}
        onSubmit={onSubmit}
        onApply={() => {}}
        onCancel={() => {}}
        onUndo={() => {}}
        mentionItems={mentionItems}
      />,
    );
  });
  return onSubmit;
}

function typeDraft(text: string) {
  const area = host!.querySelector<HTMLTextAreaElement>("textarea")!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(area, text);
  area.dispatchEvent(new Event("input", { bubbles: true }));
}

test("composer 顶行：人格触发器 + 两个 LibTV 快捷动作 chip", async () => {
  await render();
  assert.ok(host!.querySelector("[data-agent-director]"));
  assert.equal(host!.querySelector("[data-director-persona]")!.textContent!.includes("导演"), true);
  assert.ok(host!.querySelector('[data-director-action="polish-shot-language"]')!.textContent!.includes("优化镜头语言"));
  assert.ok(host!.querySelector('[data-director-action="one-line-storyboard"]')!.textContent!.includes("一句话生成分镜"));
});

test("空草稿点快捷动作：填入指令前缀 + 自动挂剧本 chip，不直接发送", async () => {
  const onSubmit = await render();
  await act(async () => { host!.querySelector<HTMLButtonElement>('[data-director-action="one-line-storyboard"]')!.click(); });
  assert.equal(host!.querySelector<HTMLTextAreaElement>("textarea")!.value, "一句话生成分镜：");
  assert.equal(onSubmit.mock.calls.length, 0);
  const chip = host!.querySelector("[data-composer-chip]");
  assert.ok(chip?.textContent!.includes("@短剧剧本 v1"));
});

test("已输入文本点快捷动作：带草稿+剧本 mention 前缀真实提交", async () => {
  const onSubmit = await render();
  await act(async () => typeDraft("一个少女复仇的故事"));
  await act(async () => { host!.querySelector<HTMLButtonElement>('[data-director-action="one-line-storyboard"]')!.click(); });
  assert.equal(onSubmit.mock.calls.length, 1);
  const [payload] = onSubmit.mock.calls[0] as [string];
  assert.ok(payload.includes("@短剧剧本 v1"));
  assert.ok(payload.includes("一句话生成分镜：一个少女复仇的故事"));
  // auto 人格不注入前缀
  assert.ok(!payload.includes("【导演人格"));
});

test("人格选择：换「视觉导演」后提交带人格前缀，写入 localStorage", async () => {
  const onSubmit = await render();
  await act(async () => { host!.querySelector<HTMLButtonElement>("[data-director-persona]")!.click(); });
  await act(async () => { host!.ownerDocument!.body.querySelector<HTMLButtonElement>('[data-persona-option="visual"]')!.click(); });
  assert.equal(window.localStorage.getItem("zhiying.agent.director-persona"), "visual");
  await act(async () => typeDraft("拆镜"));
  await act(async () => { host!.querySelector<HTMLButtonElement>('button[aria-label="发送给 Agent"]')!.click(); });
  const [payload] = onSubmit.mock.calls[0] as [string];
  assert.ok(payload.startsWith(directorPersonaById("visual").prompt));
  assert.ok(payload.includes("拆镜"));
});
