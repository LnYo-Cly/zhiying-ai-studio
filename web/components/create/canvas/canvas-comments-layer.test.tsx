/** @vitest-environment jsdom */

/**
 * 画布评论层（CanvasCommentsLayer）回归。此前函数覆盖 11%。
 *
 * 覆盖：加载与未解决计数、pin 的 canvas→screen 换算、展开收起、解决评论、
 * 评论模式下的新建（发送门槛、置顶、锚点消费）、回复串与「指派给我」筛选。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import type { AddCanvasCommentInput, CanvasComment } from "@/lib/zhiying/canvas-comments-api";
import type { ProjectMemberList } from "@/lib/zhiying/project-members-api";

const listMock = vi.fn<() => Promise<CanvasComment[]>>();
const addMock = vi.fn<(input: AddCanvasCommentInput) => Promise<CanvasComment>>();
const resolveMock = vi.fn<() => Promise<void>>();
const membersMock = vi.fn<() => Promise<ProjectMemberList>>();

vi.mock("@/lib/zhiying/canvas-comments-api", () => ({
  listCanvasComments: () => listMock(),
  addCanvasComment: (_projectId: string, input: AddCanvasCommentInput) => addMock(input),
  assignCanvasComment: () => Promise.resolve({ id: "assigned", canvasX: 0, canvasY: 0, resolved: false, body: "" } as CanvasComment),
  resolveCanvasComment: () => resolveMock(),
  reopenCanvasComment: () => Promise.resolve(),
}));
vi.mock("@/lib/zhiying/project-members-api", () => ({
  loadProjectMembers: () => membersMock(),
}));

const { CanvasCommentsLayer } = await import("./canvas-comments-layer");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const comment = (id: string, canvasX: number, canvasY: number, resolved = false): CanvasComment =>
  ({ id, canvasX, canvasY, resolved, body: `内容 ${id}` } as CanvasComment);

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([comment("c1", 100, 50), comment("c2", 10, 10, true)]);
  addMock.mockReset().mockResolvedValue(comment("c3", 200, 120));
  resolveMock.mockReset().mockResolvedValue(undefined);
  membersMock.mockReset().mockResolvedValue({ projectId: "prj_1", members: [],
    policy: { editorCanApproveAgent: true, editorCanGenerateVideo: true } });
});

type Props = Parameters<typeof CanvasCommentsLayer>[0];

function mount(overrides: Partial<Props> = {}) {
  const onCountChange = vi.fn();
  const onPendingConsumed = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<CanvasCommentsLayer
    projectId="prj_1"
    currentUserId="usr_me"
    commentMode={false}
    canvasZoom={2}
    canvasPan={{ x: 30, y: 40 }}
    pendingAnchor={null}
    onPendingConsumed={onPendingConsumed}
    onCountChange={onCountChange}
    {...overrides}
  />));
  hosts.push({ host, root });
  return { host, onCountChange, onPendingConsumed };
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const pin = (host: HTMLElement, id: string) => host.querySelector(`[data-comment-pin="${id}"]`) as HTMLElement | null;
const buttonByText = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").trim() === text) as HTMLButtonElement | undefined;

test("加载评论并按 canvas*zoom+pan 定位 pin", async () => {
  const { host, onCountChange } = mount();
  await flush();
  assert.equal(listMock.mock.calls.length, 1);
  const c1 = pin(host, "c1")!.parentElement as HTMLElement;
  // 100*2+30 = 230；50*2+40 = 140
  assert.equal(c1.style.left, "230px");
  assert.equal(c1.style.top, "140px");
  assert.equal(onCountChange.mock.calls.at(-1)![0], 1, "只有 1 条未解决");
});

test("已解决与未解决的 pin 有不同 aria-label", async () => {
  const { host } = mount();
  await flush();
  assert.equal(pin(host, "c1")!.getAttribute("aria-label"), "评论");
  assert.equal(pin(host, "c2")!.getAttribute("aria-label"), "已解决评论");
});

test("点 pin 展开，再点收起", async () => {
  const { host } = mount();
  await flush();
  assert.equal(host.querySelector("[data-comment-resolve='c1']"), null);
  act(() => { pin(host, "c1")!.click(); });
  assert.ok(host.querySelector("[data-comment-resolve='c1']"), "展开后应出现解决入口");
  act(() => { pin(host, "c1")!.click(); });
  assert.equal(host.querySelector("[data-comment-resolve='c1']"), null, "再点应收起");
});

test("解决评论调用接口并更新未解决计数", async () => {
  const { host, onCountChange } = mount();
  await flush();
  act(() => { pin(host, "c1")!.click(); });
  await act(async () => { (host.querySelector("[data-comment-resolve='c1']") as HTMLElement).click(); });
  await flush();
  assert.equal(resolveMock.mock.calls.length, 1);
  assert.equal(onCountChange.mock.calls.at(-1)![0], 0, "解决后未解决数应为 0");
});

test("非评论模式且无锚点时没有新建输入", async () => {
  const { host } = mount();
  await flush();
  assert.equal(host.querySelector("[data-comment-composer]"), null);
});

test("评论模式下有锚点显示新建输入，发送门槛与提交行为正确", async () => {
  const { host, onPendingConsumed, onCountChange } = mount({ commentMode: true, pendingAnchor: { x: 200, y: 120, nodeId: null } });
  await flush();
  const composer = host.querySelector("[data-comment-composer]");
  assert.ok(composer, "应显示新建输入");
  const send = buttonByText(host, "发送")!;
  assert.equal(send.disabled, true, "空草稿不得发送");

  const textarea = composer!.querySelector("textarea") as HTMLTextAreaElement;
  assert.equal(textarea.classList.contains("border-line"), true, "评论输入框应带可见描边");
  const filterSelect = host.querySelector("[data-comment-filter]") as HTMLSelectElement;
  assert.equal(filterSelect.classList.contains("border-line"), true, "筛选下拉应带可见描边");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(textarea, "这里转场太快");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(buttonByText(host, "发送")!.disabled, false);
  await act(async () => { buttonByText(host, "发送")!.click(); });
  await flush();
  assert.equal(addMock.mock.calls.length, 1);
  assert.equal(onPendingConsumed.mock.calls.length, 1, "提交后应消费锚点");
  assert.ok(pin(host, "c3"), "新评论应出现在图层上");
  assert.equal(onCountChange.mock.calls.at(-1)![0], 2, "新评论计入未解决");
});

test("新建根评论可直接选择指派人并随提交一起发送", async () => {
  membersMock.mockResolvedValue({ projectId: "prj_1", members: [
    { userId: "usr_assignee", email: "assignee@example.com", displayName: "小李", role: "editor", createdAt: "" },
  ], policy: { editorCanApproveAgent: true, editorCanGenerateVideo: true } });
  const { host } = mount({ commentMode: true, pendingAnchor: { x: 200, y: 120, nodeId: null } });
  await flush();
  const composer = host.querySelector("[data-comment-composer]")!;

  const select = composer.querySelector("[data-comment-new-assignee]") as HTMLSelectElement | null;
  assert.ok(select, "新建输入框应提供指派人下拉");
  assert.match(select!.textContent ?? "", /小李/, "下拉应复用项目成员列表");

  const textarea = composer.querySelector("textarea") as HTMLTextAreaElement;
  const textSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  const selectSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  act(() => {
    textSetter.call(textarea, "请补光");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    selectSetter.call(select, "usr_assignee");
    select!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await act(async () => { buttonByText(host, "发送")!.click(); });
  await flush();

  assert.equal(addMock.mock.calls.length, 1);
  assert.equal(addMock.mock.calls[0][0].assigneeUserId, "usr_assignee", "指派人应随新建请求一起发送");
});

test("取消新建会关闭输入并消费锚点", async () => {
  const { host, onPendingConsumed } = mount({ commentMode: true, pendingAnchor: { x: 10, y: 10, nodeId: null } });
  await flush();
  act(() => { buttonByText(host, "取消")!.click(); });
  assert.equal(host.querySelector("[data-comment-composer]"), null);
  assert.equal(onPendingConsumed.mock.calls.length, 1);
});

test("展开根评论渲染回复串与回复框", async () => {
  const reply = { ...comment("r1", 100, 50), parentId: "c1", authorName: "小王", body: "已补光" } as CanvasComment;
  listMock.mockResolvedValue([comment("c1", 100, 50), reply, comment("c2", 10, 10, true)]);
  const { host } = mount();
  await flush();
  act(() => { pin(host, "c1")!.click(); });
  const thread = host.querySelector("[data-comment-thread='c1']");
  assert.ok(thread, "根评论展开后应显示回复串");
  assert.match(thread!.textContent ?? "", /小王/);
  assert.match(thread!.textContent ?? "", /已补光/);
  assert.ok(thread!.querySelector("[data-comment-reply-input='c1']"), "回复串应带回复框");
  assert.equal(pin(host, "r1"), null, "回复不应单独生成画布 pin");
});

test("重新打开已解决评论后不再显示原解决人", async () => {
  const resolved = { ...comment("c1", 100, 50, true), resolvedByName: "原解决人", resolvedByUserId: "usr_resolver" } as CanvasComment;
  listMock.mockResolvedValue([resolved]);
  const { host } = mount();
  await flush();
  act(() => { pin(host, "c1")!.click(); });
  const thread = host.querySelector("[data-comment-thread='c1']")!;
  assert.match(thread.textContent ?? "", /解决人：原解决人/, "解决态应显示解决人");

  await act(async () => { (host.querySelector("[data-comment-reopen='c1']") as HTMLElement).click(); });
  await flush();

  const after = host.querySelector("[data-comment-thread='c1']")!;
  assert.doesNotMatch(after.textContent ?? "", /解决人：原解决人/, "重开后不得再显示原解决人");
  assert.ok(after.querySelector("[data-comment-resolve='c1']"), "重开后应恢复解决入口");
});

test("筛选指派给我只显示当前用户被指派的根评论", async () => {
  const mine = { ...comment("mine", 100, 50), assigneeUserId: "usr_me", assigneeName: "我", body: "归我处理" } as CanvasComment;
  const others = { ...comment("others", 10, 10), assigneeUserId: "usr_other", assigneeName: "别人", body: "别人处理" } as CanvasComment;
  listMock.mockResolvedValue([mine, others]);
  const { host } = mount();
  await flush();
  assert.ok(pin(host, "mine"));
  assert.ok(pin(host, "others"));
  const filter = host.querySelector("[data-comment-filter]") as HTMLSelectElement;
  assert.ok(filter, "评论层应提供筛选控件");
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  act(() => {
    setter.call(filter, "assigned_to_me");
    filter.dispatchEvent(new Event("change", { bubbles: true }));
  });
  assert.ok(pin(host, "mine"), "指派给我的评论仍可见");
  assert.equal(pin(host, "others"), null, "其他指派人的评论应隐藏");
});

test("无评论且未开评论模式时不显示筛选控件（不遮挡画布顶栏）", async () => {
  listMock.mockResolvedValue([]);
  const { host } = mount();
  await flush();
  assert.equal(host.querySelector("[data-comment-filter]"), null, "空画布不应常驻评论筛选");
});
