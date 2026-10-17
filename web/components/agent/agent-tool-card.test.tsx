/** @vitest-environment jsdom */

// 契约 §12.7：审批拒绝/策略拦截是工具的正常输出（用户拒绝时 SSE ok=true），
// 卡片必须显示「已拒绝」，不能按 ok 布尔渲染成「已完成」或「失败」。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { AgentToolCard, toolPartState, type AgentToolPart } from "./agent-tool-card";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function part(overrides: Partial<AgentToolPart>): AgentToolPart {
  return { type: "tool", toolName: "workspace_propose_ops", callId: "c1", state: "finished", ...overrides } as AgentToolPart;
}

function render(value: AgentToolPart): HTMLDivElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AgentToolCard part={value} />));
  return host;
}

/** 卡片默认折叠，正文（ToolContent）要展开才挂载。 */
function expand(container: HTMLDivElement) {
  const trigger = container.querySelector("button");
  expect(trigger).toBeTruthy();
  act(() => trigger!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

const userDenied = {
  ok: false,
  status: "denied",
  denial: { reason: "user_denied", note: "这个方案不合适", retryable: false },
  error: "User rejected this ops proposal; do not retry the same proposal.",
  message: "The user denied this call; do not retry the same call.",
};

const policyBlocked = {
  ok: false,
  status: "blocked",
  denial: { reason: "policy_denied", retryable: false },
  error: "Session permission is read_only: generation requests are disabled.",
};

test("状态映射：拒绝/拦截 → 已拒绝，真失败 → 失败，成功 → 已完成，进行中 → 进行中", () => {
  // 用户拒绝时后端把拒绝作为工具输出返回，SSE ok=true。
  expect(toolPartState(part({ ok: true, result: userDenied }))).toBe("output-denied");
  expect(toolPartState(part({ ok: false, result: policyBlocked }))).toBe("output-denied");
  expect(toolPartState(part({ ok: false, result: { error: "boom" } }))).toBe("output-error");
  expect(toolPartState(part({ ok: true, result: { ok: true, nodes: 3 } }))).toBe("output-available");
  expect(toolPartState(part({ state: "running" }))).toBe("input-available");
  // run 挂起/终止导致的中断不是「已完成」。
  expect(toolPartState(part({ ok: false, interrupted: true }))).toBe("output-error");
});

test("运行中断：显示「已中断」说明，不显示「已完成」", () => {
  const container = render(part({ ok: false, interrupted: true }));
  expand(container);
  expect(container.textContent).toContain("运行已中断：该工具没有返回结果");
  expect(container.textContent).not.toContain("已完成");
});

test("用户拒绝：显示「已拒绝」+ 备注，不显示「已完成」/「失败」", () => {
  const container = render(part({ ok: true, result: userDenied }));
  expand(container);
  expect(container.textContent).toContain("已拒绝：这个方案不合适");
  expect(container.textContent).not.toContain("已完成");
  expect(container.textContent).not.toContain("失败");
});

test("只读拦截：显示「已拒绝」+ 只读说明，不显示「失败」", () => {
  const container = render(part({ ok: false, result: policyBlocked }));
  expand(container);
  expect(container.textContent).toContain("只读会话不允许该操作");
  expect(container.textContent).not.toContain("失败");
});
