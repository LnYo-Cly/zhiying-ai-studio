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

test("存量 Java-dump 选项 label 解包为可读文本，提交仍回传 optionIds", () => {
  const answers: AskUserAnswerInput[][] = [];
  render(pendingAskUser([{
    id: "q_0", question: "你说的「场景卡」具体指哪种节点？",
    options: [
      { id: "opt_0", label: "{label=新建一个场景卡节点, value=scene}" },
      { id: "opt_1", label: "{value=画布操作（添加节点）}" },
    ], allowFreeText: true,
  }]), (submitted) => answers.push(submitted));
  expect(document.body.textContent).toContain("新建一个场景卡节点");
  expect(document.body.textContent).toContain("画布操作（添加节点）");
  expect(document.body.textContent).not.toContain("{label=");
  expect(document.body.textContent).not.toContain("{value=");
  clickBy("value", "opt_0");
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

function renderBody(messages: AgentMessage[], extra: { preview?: Parameters<typeof AgentChatBody>[0]["preview"]; onApproveSession?: () => void; onCancel?: (note?: string) => void } = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AgentChatBody
      messages={messages}
      preview={extra.preview ?? null}
      pendingAskUser={null}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={extra.onCancel ?? (() => {})}
      onApproveSession={extra.onApproveSession}
    />,
  ));
}

test("连续 tool parts 折叠成组：组摘要行计数正确，单条仍独立成卡", () => {
  const messages: AgentMessage[] = [{
    id: "m_t", role: "assistant", text: "",
    parts: [
      { type: "tool", toolName: "workspace_get_summary", callId: "c_1", state: "finished", ok: true },
      { type: "tool", toolName: "list_models", callId: "c_2", state: "finished", ok: true },
      { type: "tool", toolName: "workspace_propose_ops", callId: "c_3", state: "running" },
      { type: "text", text: "处理完成", state: "done", partId: "p_1" },
      { type: "tool", toolName: "list_models", callId: "c_4", state: "finished", ok: true },
    ],
  }];
  renderBody(messages);
  const groups = document.querySelectorAll("[data-agent-tool-group]");
  expect(groups).toHaveLength(1);
  expect(groups[0].textContent).toContain("工具调用 × 3");
  expect(groups[0].textContent).toContain("进行中");
});

test("连续 task parts 渲染为计划进度卡", () => {
  const messages: AgentMessage[] = [{
    id: "m_p", role: "assistant", text: "",
    parts: [
      { type: "task", taskId: "t_1", title: "读取画布", status: "done" },
      { type: "task", taskId: "t_2", title: "生成节点", status: "running" },
      { type: "task", taskId: "t_3", title: "连线", status: "created" },
    ],
  }];
  renderBody(messages);
  const card = document.querySelector("[data-agent-plan-card]");
  expect(card).toBeTruthy();
  expect(card!.textContent).toContain("执行计划");
  expect(card!.textContent).toContain("读取画布");
  expect(card!.textContent).toContain("进行中 1/3");
});

test("审批卡展示 ops 摘要并提供批准/拒绝/本会话批准", () => {
  let sessionApproved = 0;
  renderBody([], {
    onApproveSession: () => { sessionApproved += 1; },
    preview: {
      id: "prev_1", text: "reply", status: "pending", createdAt: "2026-09-19T00:00:00Z",
      operations: [
        { id: "op_1", kind: "add-node", title: "新增角色", summary: "创建主角色卡", nodeKind: "character", confirmRequired: false },
        { id: "op_2", kind: "generate-video", title: "生成任务", summary: "雨夜街道视频", confirmRequired: true },
      ],
    },
  });
  const card = document.querySelector("[data-agent-preview]");
  expect(card).toBeTruthy();
  expect(card!.textContent).toContain("画布操作审批");
  expect(card!.textContent).toContain("新增角色");
  expect(card!.textContent).toContain("需确认");
  const labels = Array.from(card!.querySelectorAll("button")).map((button) => button.textContent?.trim());
  expect(labels.some((text) => text?.includes("确认并批准"))).toBe(true);
  expect(labels.some((text) => text?.includes("本会话批准"))).toBe(true);
  expect(labels.some((text) => text?.includes("拒绝"))).toBe(true);
  clickBy("text", "本会话批准");
  expect(sessionApproved).toBe(1);
});

test("拒绝审批可填原因并随决议回传（留空则纯拒绝）", () => {
  const notes: Array<string | undefined> = [];
  const preview: NonNullable<Parameters<typeof AgentChatBody>[0]["preview"]> = {
    id: "prev_r", text: "reply", status: "pending" as const, createdAt: "2026-09-19T00:00:00Z",
    operations: [{ id: "op_r", kind: "add-node", title: "新增角色", summary: "创建主角色卡", confirmRequired: false }],
  };
  renderBody([], { preview, onCancel: (note?: string) => { notes.push(note); } });
  const card = document.querySelector("[data-agent-preview]")!;
  const rejectButton = Array.from(card.querySelectorAll("button")).find((button) => button.textContent?.includes("拒绝"))!;
  act(() => rejectButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  const textarea = document.querySelector("[data-agent-reject-note] textarea") as HTMLTextAreaElement;
  expect(textarea).toBeTruthy();
  // 备注会进模型上下文与历史消息：限制长度，避免误贴长文撑爆上下文。
  expect(textarea.maxLength).toBe(500);
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(textarea, "先别落画布，改完剧本再来");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  clickBy("text", "确认拒绝");
  expect(notes).toEqual(["先别落画布，改完剧本再来"]);
});

test("拒绝审批留空时回传 undefined（不附带 note）", () => {
  const notes: Array<string | undefined> = [];
  renderBody([], {
    preview: {
      id: "prev_e", text: "reply", status: "pending" as const, createdAt: "2026-09-19T00:00:00Z",
      operations: [{ id: "op_e", kind: "add-node", title: "新增角色", summary: "创建主角色卡", confirmRequired: false }],
    },
    onCancel: (note?: string) => { notes.push(note); },
  });
  const card = document.querySelector("[data-agent-preview]")!;
  const rejectButton = Array.from(card.querySelectorAll("button")).find((button) => button.textContent?.includes("拒绝"))!;
  act(() => rejectButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  clickBy("text", "确认拒绝");
  expect(notes).toEqual([undefined]);
});
