/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { AgentPanel } from "./agent-panel";
import type { AgentMentionItem } from "./agent-panel-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(props: { presetMentions?: AgentMentionItem[] }) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AgentPanel
      messages={[]}
      preview={null}
      canUndo={false}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={() => {}}
      onUndo={() => {}}
      mentionItems={[{ id: "n1", label: "视频节点 1", kind: "视频" }, { id: "n2", label: "图片节点 2", kind: "图片" }]}
      {...props}
    />,
  ));
}

test("preset mentions from follow mode appear as inline tokens in the agent composer", () => {
  render({ presetMentions: [{ id: "n1", label: "视频节点 1", kind: "视频" }] });
  // 行内 token：位于输入区（contenteditable）内，而非 textarea 上方的 chip 行。
  const token = document.querySelector("[data-composer-scroll] .composer-mention");
  expect(token?.textContent).toContain("@视频节点 1");
  expect(document.querySelector("[data-composer-chip]")).toBeNull();
});

test("updated preset mentions merge without duplicating tokens", () => {
  render({ presetMentions: [{ id: "n1", label: "视频节点 1", kind: "视频" }] });
  act(() => root?.render(
    <AgentPanel
      messages={[]}
      preview={null}
      canUndo={false}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={() => {}}
      onUndo={() => {}}
      mentionItems={[{ id: "n1", label: "视频节点 1", kind: "视频" }, { id: "n2", label: "图片节点 2", kind: "图片" }]}
      presetMentions={[{ id: "n1", label: "视频节点 1", kind: "视频" }, { id: "n2", label: "图片节点 2", kind: "图片" }]}
    />,
  ));
  const tokens = [...document.querySelectorAll("[data-composer-scroll] .composer-mention")];
  expect(tokens.length).toBe(2);
});

test("prefilled asset attachment keeps its label and submits its structured id", async () => {
  const onSubmit = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AgentPanel
      messages={[]}
      preview={null}
      canUndo={false}
      onSubmit={onSubmit}
      onApply={() => {}}
      onCancel={() => {}}
      onUndo={() => {}}
      mentionItems={[{ id: "asset_one", label: "原图.png", kind: "资产" }]}
      prefill={{ token: 1, text: "", attachments: [{ kind: "asset", assetId: "asset_one" }] }}
    />,
  ));

  expect(document.querySelector("[data-composer-scroll] .composer-mention")?.textContent).toContain("@原图.png");
  const submit = document.querySelector<HTMLButtonElement>('button[aria-label="发送给 Agent"]');
  expect(submit?.disabled).toBe(false);
  await act(async () => {
    submit?.click();
    await Promise.resolve();
  });
  expect(onSubmit).toHaveBeenCalledWith("", [{ kind: "asset", assetId: "asset_one" }]);
});
