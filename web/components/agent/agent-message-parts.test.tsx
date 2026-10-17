/** @vitest-environment jsdom */

// 契约 §10.1：思考段只在 state=streaming 期间强制展开且不可收起；段结束后恢复折叠交互。
// 折叠原语是 @base-ui/react：面板展开为 data-open，触发器展开为 data-panel-open。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { AgentMessageParts } from "./agent-message-parts";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";

// 思考正文走 streamdown 重链（shiki/mermaid），本测试只验证折叠行为，替换为纯文本渲染器。
vi.mock("streamdown", () => ({
  Streamdown: ({ children }: { children: string }) => <div>{children}</div>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

async function render(parts: AgentMessagePart[]): Promise<HTMLDivElement> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AgentMessageParts parts={parts} />));
  await act(async () => {}); // 让 lazy 渲染器解析落在 act 内
  return host;
}

function click(target: Element) {
  act(() => target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

test("流式期思考块强制展开：头部不是折叠按钮", async () => {
  const container = await render([{ type: "reasoning", text: "先想想", state: "streaming" }]);
  expect(container.textContent).toContain("思考中…");
  // 没有 button = 用户点不出「收起后被立刻弹开」的假 affordance。
  expect(container.querySelector("button")).toBeNull();
  expect(container.querySelector("[data-open]")).toBeTruthy();
});

test("段结束后恢复手动折叠：头部是按钮，点击可展开", async () => {
  const container = await render([{ type: "reasoning", text: "先想想", state: "done" }]);
  expect(container.textContent).toContain("已思考");
  const trigger = container.querySelector("button");
  expect(trigger).toBeTruthy();
  expect(trigger!.hasAttribute("data-panel-open")).toBe(false);
  click(trigger!);
  await act(async () => {});
  expect(trigger!.hasAttribute("data-panel-open")).toBe(true);
  expect(container.querySelector("[data-open]")).toBeTruthy();
});
