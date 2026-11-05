/** @vitest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentMessageQueue } from "./use-agent-message-queue";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Queue = ReturnType<typeof useAgentMessageQueue>;
type Submit = (text: string, attachments?: unknown) => Promise<boolean>;
let root: Root | null = null;

afterEach(() => { act(() => root?.unmount()); root = null; });

/** 默认 submit 成功（本轮起跑）；宿主运行态由测试用 idle 驱动。 */
async function setup(initialIdle: boolean, submit = vi.fn<Submit>(async () => true)) {
  const current: { value: Queue | null } = { value: null };
  function Harness({ idle }: { idle: boolean }) {
    current.value = useAgentMessageQueue({ idle, submit });
    return null;
  }
  root = createRoot(document.createElement("div"));
  // async act：把 submit 结果的 microtask 一并冲掉。
  const render = (idle: boolean) => act(async () => { root!.render(createElement(Harness, { idle })); });
  const run = (fn: (queue: Queue) => void) => act(async () => { fn(current.value!); });
  await render(initialIdle);
  return { submit, render, run, queue: () => current.value! };
}

/** 手动决定结果的 submit：模拟请求在途。 */
function deferredSubmit() {
  const pending: Array<(ok: boolean) => void> = [];
  const submit = vi.fn<Submit>(() => new Promise<boolean>((resolve) => { pending.push(resolve); }));
  return { submit, settle: (ok: boolean) => act(async () => { pending.shift()?.(ok); }) };
}

describe("useAgentMessageQueue", () => {
  it("空闲且队列为空时直接发送", async () => {
    const { submit, run, queue } = await setup(true);
    await run((q) => q.enqueueOrSubmit("你好"));
    expect(submit).toHaveBeenCalledWith("你好", undefined);
    expect(queue().queuedMessages).toEqual([]);
  });

  it("运行中提交只入队，不发送", async () => {
    const { submit, run, queue } = await setup(false);
    await run((q) => q.enqueueOrSubmit("下一步", [{ kind: "node", nodeId: "n1" }]));
    expect(submit).not.toHaveBeenCalled();
    expect(queue().queuedMessages).toMatchObject([{ text: "下一步", attachments: [{ kind: "node", nodeId: "n1" }] }]);
  });

  it("空闲后按顺序每次只发一条，本轮跑完再发下一条", async () => {
    const { submit, render, run, queue } = await setup(false);
    await run((q) => q.enqueueOrSubmit("一"));
    await run((q) => q.enqueueOrSubmit("二"));
    await render(true);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenLastCalledWith("一", undefined);
    expect(queue().queuedMessages.map((item) => item.text)).toEqual(["二"]);
    await render(false);
    expect(submit).toHaveBeenCalledTimes(1);
    await render(true);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith("二", undefined);
  });

  it("撤回后的消息不会发送", async () => {
    const { submit, render, run, queue } = await setup(false);
    await run((q) => q.enqueueOrSubmit("撤掉我"));
    await run((q) => q.removeQueued(queue().queuedMessages[0].id));
    await render(true);
    expect(submit).not.toHaveBeenCalled();
  });

  it("出队那条发送失败即暂停，剩余消息不打到失败的后端；继续后再发", async () => {
    const submit = vi.fn<Submit>(async () => false);
    const { render, run, queue } = await setup(false, submit);
    await run((q) => q.enqueueOrSubmit("一"));
    await run((q) => q.enqueueOrSubmit("二"));
    await render(true);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(queue().queuePaused).toBe(true);
    expect(queue().queuedMessages.map((item) => item.text)).toEqual(["二"]);
    submit.mockResolvedValue(true);
    await run((q) => q.resumeQueue());
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith("二", undefined);
    expect(queue().queuePaused).toBe(false);
  });

  it("失败时宿主 busy→空闲闪一下，结果出来前不发下一条", async () => {
    const { submit, settle } = deferredSubmit();
    const { render, run, queue } = await setup(false, submit);
    await run((q) => q.enqueueOrSubmit("一"));
    await run((q) => q.enqueueOrSubmit("二"));
    await render(true);
    await render(false);
    await render(true);
    expect(submit).toHaveBeenCalledTimes(1);
    await settle(false);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(queue().queuePaused).toBe(true);
  });

  it("队列清空后直接发送会清掉暂停", async () => {
    const submit = vi.fn<Submit>(async () => false);
    const { render, run, queue } = await setup(false, submit);
    await run((q) => q.enqueueOrSubmit("一"));
    await render(true);
    expect(queue().queuePaused).toBe(true);
    await run((q) => q.enqueueOrSubmit("重新来"));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(queue().queuePaused).toBe(false);
  });
});
