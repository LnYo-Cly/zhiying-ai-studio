/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, test, vi } from "vitest";

import { AgentPanel } from "./agent-panel";
import type { AgentMentionItem } from "./agent-panel-types";
import { directorPersonaById } from "@/lib/zhiying/director-persona";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 的 Range/Element 未实现 getClientRects/getBoundingClientRect；
// ProseMirror 在事务后 scrollToSelection→coordsAtPos 会调用它们（与 canvas 测试同款桩）。
beforeAll(() => {
  const emptyRect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  const emptyList = { item: () => null, length: 0 } as unknown as DOMRectList;
  Element.prototype.getClientRects = function getClientRects() { return emptyList; };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  const rangeCtor = globalThis.Range;
  if (rangeCtor?.prototype) {
    rangeCtor.prototype.getClientRects = function getClientRects() { return emptyList; };
    rangeCtor.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  }
});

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

// 行内输入区是 TipTap contenteditable：走真实 paste 事件路径注入文本
// （PM editHandlers.paste 读取 clipboardData.getData("text/plain")）。
function typeDraft(text: string) {
  const area = host!.querySelector<HTMLElement>('[contenteditable="true"]')!;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? text : "") },
  });
  area.dispatchEvent(event);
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
  // 草稿文本与剧本 token 都在内容输入区（行内），不再有 textarea / 上方 chip 行。
  assert.ok(host!.querySelector('[contenteditable="true"]')!.textContent!.includes("一句话生成分镜："));
  assert.equal(onSubmit.mock.calls.length, 0);
  const chip = host!.querySelector(".composer-mention");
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
  const autoOpt = host!.ownerDocument!.body.querySelector<HTMLButtonElement>('[data-persona-option="auto"]')!;
  const visualOpt = host!.ownerDocument!.body.querySelector<HTMLButtonElement>('[data-persona-option="visual"]')!;
  assert.equal(autoOpt.getAttribute("aria-pressed"), "true");
  assert.equal(visualOpt.getAttribute("aria-pressed"), "false");
  await act(async () => { visualOpt.click(); });
  assert.equal(window.localStorage.getItem("zhiying.agent.director-persona"), "visual");
  await act(async () => typeDraft("拆镜"));
  await act(async () => { host!.querySelector<HTMLButtonElement>('button[aria-label="发送给 Agent"]')!.click(); });
  const [payload] = onSubmit.mock.calls[0] as [string];
  assert.ok(payload.startsWith(directorPersonaById("visual").prompt));
  assert.ok(payload.includes("拆镜"));
});
