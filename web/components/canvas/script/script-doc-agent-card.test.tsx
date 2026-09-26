/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ScriptDocAgentCard } from "./script-doc-agent-card";
import type { ScriptAgentBridge } from "@/lib/zhiying/script-doc";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Array<{ root: Root; container: HTMLElement }> = [];

afterEach(async () => {
  while (roots.length) {
    const { root, container } = roots.pop()!;
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

const bridge = (over: Partial<ScriptAgentBridge> = {}): ScriptAgentBridge => ({ messages: [], locked: false, send: vi.fn(), ...over });
const reply = (text = "## 故事大纲\n新内容"): AgentMessage => ({ id: "a1", role: "assistant", text });

function mountCard(_props: Partial<Parameters<typeof ScriptDocAgentCard>[0]> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  return { root, container };
}

test("无 bridge：提示 Agent 会话未连接", async () => {
  const { root, container } = mountCard();
  await act(async () => {
    root.render(<ScriptDocAgentCard request={null} reply={null} docEmpty onStartEpisode={() => {}} onStartAdjust={() => {}} onApplyReply={() => {}} onDiscardRequest={() => {}} />);
  });
  assert.ok(container.textContent?.includes("Agent 会话未连接"));
});

test("空闲态：「确认，开始写第 1 集剧本」+「先调整大纲或人物」；docEmpty 时禁用主按钮", async () => {
  const { root, container } = mountCard();
  await act(async () => {
    root.render(<ScriptDocAgentCard bridge={bridge()} request={null} reply={null} docEmpty onStartEpisode={() => {}} onStartAdjust={() => {}} onApplyReply={() => {}} onDiscardRequest={() => {}} />);
  });
  const confirm = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("第 1 集"))!;
  assert.ok(confirm.disabled);
  assert.ok(container.textContent?.includes("先调整大纲或人物"));
});

test("在途请求：显示等待文案 + liveText；回复到达 → 按 kind 给应用按钮", async () => {
  const { root, container } = mountCard();
  const send = vi.fn();
  await act(async () => {
    root.render(<ScriptDocAgentCard bridge={bridge({ send, liveText: "生成中片段" })} request={{ kind: "episode", baseline: 1 }} reply={null} docEmpty={false} onStartEpisode={() => {}} onStartAdjust={() => {}} onApplyReply={() => {}} onDiscardRequest={() => {}} />);
  });
  assert.ok(container.textContent?.includes("正在写第 1 集剧本"));
  assert.ok(container.textContent?.includes("生成中片段"));

  await act(async () => {
    root.render(<ScriptDocAgentCard bridge={bridge({ send })} request={{ kind: "section", baseline: 1 }} reply={reply()} docEmpty={false} onStartEpisode={() => {}} onStartAdjust={() => {}} onApplyReply={() => {}} onDiscardRequest={() => {}} />);
  });
  assert.ok(container.textContent?.includes("替换选中段落"));
});

test("「先调整大纲或人物」展开输入 → 发送回调带反馈文本", async () => {
  const { root, container } = mountCard();
  const adjusts: string[] = [];
  await act(async () => {
    root.render(<ScriptDocAgentCard bridge={bridge()} request={null} reply={null} docEmpty={false} onStartEpisode={() => {}} onStartAdjust={(f) => adjusts.push(f)} onApplyReply={() => {}} onDiscardRequest={() => {}} />);
  });
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("先调整大纲"))?.click();
  });
  const textarea = container.querySelector("textarea")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(textarea, "把结局改成开放式");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("发送给 Agent"))?.click();
  });
  assert.deepEqual(adjusts, ["把结局改成开放式"]);
});
