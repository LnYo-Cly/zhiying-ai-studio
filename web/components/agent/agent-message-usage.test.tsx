/** @vitest-environment jsdom */

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { AgentChatBody } from "./agent-chat-body";
import { AgentMessageUsage } from "./agent-message-usage";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
Element.prototype.scrollIntoView = () => {};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mount(node: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
}

test("消息用量：输入/输出/缓存命中/缓存写入 + 本回合积分徽标", () => {
  mount(<AgentMessageUsage tokenInput={12340} tokenOutput={812} cacheReadTokens={9120} cacheCreationTokens={0} creditsCharged={1} />);
  const usage = document.querySelector("[data-message-usage]")!;
  expect(usage.textContent).toContain("输入 12,340");
  expect(usage.textContent).toContain("输出 812");
  expect(usage.textContent).toContain("缓存命中 9,120");
  expect(usage.textContent).toContain("缓存写入 0");
  expect(usage.textContent).toContain("本回合 -1 积分 · 按次计费");
});

test("消息用量：未上报缓存显示「—」，0 积分不显示徽标", () => {
  mount(<AgentMessageUsage tokenInput={1200} tokenOutput={30} cacheReadTokens={null} cacheCreationTokens={null} creditsCharged={0} />);
  const usage = document.querySelector("[data-message-usage]")!;
  expect(usage.textContent).toContain("缓存命中 —");
  expect(usage.textContent).toContain("缓存写入 —");
  expect(usage.textContent).not.toContain("0 积分");
  expect(document.querySelector("[data-credits-badge]")).toBeNull();
});

test("chat body：只有 assistant 消息底部渲染用量", () => {
  const messages: AgentMessage[] = [
    { id: "u1", role: "user", text: "做一个分镜" },
    {
      id: "a1", role: "assistant", text: "好的", tokenInput: 210344, tokenOutput: 12190,
      cacheReadTokens: 160220, cacheCreationTokens: null, creditsCharged: 2,
    },
    { id: "a2", role: "assistant", text: "旧消息" },
  ];
  mount(<AgentChatBody messages={messages} preview={null} onSubmit={() => {}} onApply={() => {}} onCancel={() => {}} />);
  const rows = document.querySelectorAll("[data-message-usage]");
  expect(rows).toHaveLength(1);
  expect(rows[0].textContent).toContain("缓存命中 160,220");
  expect(rows[0].textContent).toContain("本回合 -2 积分");
});
