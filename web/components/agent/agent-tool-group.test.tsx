/** @vitest-environment jsdom */

// 折叠组摘要与卡片同一判定：拒绝（用户拒绝时 ok=true / 只读拦截 ok=false）算「已拒绝」，不算「失败」。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { AgentToolGroup } from "./agent-tool-group";
import type { AgentToolPart } from "./agent-tool-card";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function tool(callId: string, overrides: Partial<AgentToolPart> = {}): AgentToolPart {
  return { type: "tool", toolName: "workspace_propose_ops", callId, state: "finished", ok: true, result: { ok: true }, ...overrides } as AgentToolPart;
}

const denied = { ok: false, status: "denied", denial: { reason: "user_denied", retryable: false } };
const blocked = { ok: false, status: "blocked", denial: { reason: "policy_denied", retryable: false } };

function summary(tools: AgentToolPart[]): string {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AgentToolGroup tools={tools} />));
  return host.textContent ?? "";
}

test("组内拒绝：摘要显示「N 已拒绝」，不显示失败", () => {
  const text = summary([tool("c1", { ok: true, result: denied }), tool("c2", { ok: false, result: blocked })]);
  expect(text).toContain("2 已拒绝");
  expect(text).not.toContain("失败");
});

test("真失败优先：拒绝 + 失败 → 只报失败数", () => {
  const text = summary([tool("c1", { ok: true, result: denied }), tool("c2", { ok: false, result: { error: "boom" } })]);
  expect(text).toContain("1 失败");
  expect(text).not.toContain("已拒绝");
  expect(host?.querySelector(".text-accent-danger")?.textContent).toContain("1 失败");
});

test("进行中优先于一切", () => {
  const text = summary([tool("c1", { ok: false, result: denied }), tool("c2", { state: "running" })]);
  expect(text).toContain("进行中");
});

test("全成功 → 已完成", () => {
  expect(summary([tool("c1"), tool("c2")])).toContain("已完成");
});
