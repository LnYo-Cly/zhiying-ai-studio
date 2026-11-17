/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";

import { ComposerRichInput } from "./composer-rich-input";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

beforeAll(() => {
  const emptyRect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  const emptyList = { item: () => null, length: 0 } as unknown as DOMRectList;
  Element.prototype.getClientRects = function getClientRects() { return emptyList; };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  if (globalThis.Range?.prototype) {
    Range.prototype.getClientRects = function getClientRects() { return emptyList; };
    Range.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  }
});

const EDGE_TOKENS = [{ edgeId: "edge_1", nodeId: "node_1", kind: "image", label: "图片1" }];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = "";
});

function render(props: {
  initialPrompt: string;
  externalPrompt?: string;
  externalSyncVersion?: number;
}) {
  root?.render(
    <ComposerRichInput
      initialPrompt={props.initialPrompt}
      externalPrompt={props.externalPrompt}
      externalSyncVersion={props.externalSyncVersion}
      placeholder="输入 @ 引用"
      mentionItems={[]}
      edgeTokens={EDGE_TOKENS}
      onPromptChange={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
}

async function mount(props: { initialPrompt: string; externalPrompt?: string; externalSyncVersion?: number }) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { render(props); await Promise.resolve(); });
}

const rich = () => container?.querySelector<HTMLElement>('[data-composer-rich-editor] [contenteditable="true"]');

test("同节点外部同步版本变化后编辑器文本真实更新，并保留入边 token", async () => {
  await mount({ initialPrompt: "旧提示词", externalPrompt: "旧提示词", externalSyncVersion: 0 });
  expect(rich()?.textContent).toContain("旧提示词");

  await act(async () => {
    render({ initialPrompt: "旧提示词", externalPrompt: "翻译后的提示词 @图片1", externalSyncVersion: 1 });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(rich()?.textContent).toContain("翻译后的提示词");
  expect(rich()?.textContent).toContain("图片1");
  expect(rich()?.querySelector(".composer-mention")).not.toBeNull();
});

test("普通输入（externalSyncVersion 不变）不重播外部文本或抢焦点", async () => {
  await mount({ initialPrompt: "用户正在输入", externalPrompt: "用户正在输入", externalSyncVersion: 0 });
  const editor = rich();
  expect(editor).toBeTruthy();
  editor!.focus();
  expect(document.activeElement).toBe(editor);

  await act(async () => {
    render({ initialPrompt: "用户正在输入", externalPrompt: "不应回灌的外部文本", externalSyncVersion: 0 });
    await Promise.resolve();
  });

  expect(rich()?.textContent).toContain("用户正在输入");
  expect(rich()?.textContent).not.toContain("不应回灌的外部文本");
  expect(document.activeElement).toBe(rich());
});
