/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { AgentChatBody } from "./agent-chat-body";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import type { AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 未实现 scrollIntoView；问卷出现时会调用以滚入视野。
Element.prototype.scrollIntoView = () => {};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(askUser: AskUserPending, onAnswer: (answers: AskUserAnswerInput[]) => void) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AgentChatBody
      messages={[]}
      preview={null}
      pendingAskUser={askUser}
      onAskUserAnswer={onAnswer}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={() => {}}
    />,
  ));
}

function clickBy(name: "value" | "text", key: string) {
  const target = name === "value"
    ? document.querySelector(`input[value="${key}"]`)
    : Array.from(document.querySelectorAll("button")).find((button) => button.textContent === key);
  expect(target, `missing control ${name}=${key}`).toBeTruthy();
  act(() => target!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

function pendingAskUser(questions: AskUserPending["request"]["questions"]): AskUserPending {
  return { id: "ask_1", runId: "run_1", sessionId: "s_1", status: "pending", request: { questions } };
}

test("单题问卷：选择选项后提交，回传 optionIds", () => {
  const answers: AskUserAnswerInput[][] = [];
  render(pendingAskUser([{
    id: "q_0", question: "用 9:16 还是 16:9？",
    options: [{ id: "opt_0", label: "9:16 竖屏" }, { id: "opt_1", label: "16:9 横屏" }], allowFreeText: true,
  }]), (submitted) => answers.push(submitted));
  clickBy("value", "opt_0");
  clickBy("text", "提交回答");
  expect(answers).toEqual([[{ questionId: "q_0", optionIds: ["opt_0"] }]]);
});

test("多题问卷：逐题作答后一次提交全部答案", () => {
  const answers: AskUserAnswerInput[][] = [];
  render(pendingAskUser([
    { id: "q_0", question: "画幅？", options: [{ id: "opt_a", label: "9:16" }], allowFreeText: true },
    { id: "q_1", question: "时长？", options: [{ id: "opt_b", label: "15 秒" }], allowFreeText: true },
  ]), (submitted) => answers.push(submitted));
  clickBy("value", "opt_a");
  clickBy("text", "下一步");
  clickBy("value", "opt_b");
  clickBy("text", "提交回答");
  expect(answers).toEqual([[
    { questionId: "q_0", optionIds: ["opt_a"] },
    { questionId: "q_1", optionIds: ["opt_b"] },
  ]]);
});

test("多选题：勾选多个选项全部回传", () => {
  const answers: AskUserAnswerInput[][] = [];
  render(pendingAskUser([{
    id: "q_0", question: "需要哪些参考？", multiple: true,
    options: [{ id: "opt_1", label: "角色卡" }, { id: "opt_2", label: "场景图" }, { id: "opt_3", label: "分镜" }], allowFreeText: false,
  }]), (submitted) => answers.push(submitted));
  clickBy("value", "opt_1");
  clickBy("value", "opt_2");
  clickBy("text", "提交回答");
  expect(answers).toEqual([[{ questionId: "q_0", optionIds: ["opt_1", "opt_2"] }]]);
});

test("defaultChoice 对应选项默认勾选，直接提交即生效", () => {
  const answers: AskUserAnswerInput[][] = [];
  render(pendingAskUser([{
    id: "q_0", question: "用 9:16 还是 16:9？", defaultChoice: "9:16 竖屏",
    options: [{ id: "opt_0", label: "9:16 竖屏" }, { id: "opt_1", label: "16:9 横屏" }], allowFreeText: true,
  }]), (submitted) => answers.push(submitted));
  clickBy("text", "提交回答");
  expect(answers).toEqual([[{ questionId: "q_0", optionIds: ["opt_0"] }]]);
});

test("旧单题快照 request 兜底合成一题", () => {
  const answers: AskUserAnswerInput[][] = [];
  render({
    id: "ask_2", runId: "run_1", sessionId: "s_1", status: "pending",
    request: { question: "继续吗？", allowFreeText: true, options: [{ id: "opt_0", label: "继续" }] },
  }, (submitted) => answers.push(submitted));
  clickBy("value", "opt_0");
  clickBy("text", "提交回答");
  expect(answers).toEqual([[{ questionId: "q_0", optionIds: ["opt_0"] }]]);
});

test("长文本 assistant 消息给「创建分镜脚本」按钮并派发落画布事件；短文本/用户消息不给", () => {
  const received: Array<{ text?: string }> = [];
  const onEvent = (e: Event) => received.push((e as CustomEvent<{ text?: string }>).detail);
  window.addEventListener("zhiying:agent-to-script", onEvent);
  const messages: AgentMessage[] = [
    { id: "m_0", role: "user", text: "INT. 天台 - 夜\n少女站在天台边缘，风掀起衣角，城市灯火在身后铺开。" },
    { id: "m_1", role: "assistant", text: "好的，我来帮你。" },
    { id: "m_2", role: "assistant", text: "INT. 天台 - 夜\n少女站在天台边缘，风掀起衣角，城市灯火在身后铺开。\n\n少女（低声）\n又是这样的一天。" },
  ];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AgentChatBody
      messages={messages}
      preview={null}
      pendingAskUser={null}
      onAskUserAnswer={() => {}}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={() => {}}
    />,
  ));
  try {
    const buttons = Array.from(document.querySelectorAll("button[data-agent-to-script]"));
    // 只有长文本 assistant 消息（m_2）给按钮：用户消息与短回复都不给
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toContain("创建分镜脚本");
    act(() => buttons[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(received).toHaveLength(1);
    expect(received[0]?.text).toContain("INT. 天台 - 夜");
  } finally {
    window.removeEventListener("zhiying:agent-to-script", onEvent);
  }
});
