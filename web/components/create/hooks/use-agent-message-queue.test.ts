/** @vitest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentMessageQueue } from "./use-agent-message-queue";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Queue = ReturnType<typeof useAgentMessageQueue>;
let root: Root | null = null;

afterEach(() => { act(() => root?.unmount()); root = null; });

/** 默认 submit 永不结束：模拟"本轮在跑"，由测试用 idle 驱动宿主状态。 */
function setup(initialIdle: boolean, submit = vi.fn((_text: string, _attachments?: unknown) => new Promise<void>(() => {}))) {
  const current: { value: Queue | null } = { value: null };
  function Harness({ idle }: { idle: boolean }) {
    current.value = useAgentMessageQueue({ idle, submit });
    return null;
  }
  root = createRoot(document.createElement("div"));
  const render = (idle: boolean) => act(() => root!.render(createElement(Harness, { idle })));
  render(initialIdle);
  return { submit, render, queue: () => current.value! };
}

describe("useAgentMessageQueue", () => {
  it("空闲且队列为空时直接发送", () => {
    const { submit, queue } = setup(true);
    act(() => queue().enqueueOrSubmit("你好"));
    expect(submit).toHaveBeenCalledWith("你好", undefined);
    expect(queue().queuedMessages).toEqual([]);
  });

  it("运行中提交只入队，不发送", () => {
    const { submit, queue } = setup(false);
    act(() => queue().enqueueOrSubmit("下一步", [{ kind: "node", nodeId: "n1" }]));
    expect(submit).not.toHaveBeenCalled();
    expect(queue().queuedMessages).toMatchObject([{ text: "下一步", attachments: [{ kind: "node", nodeId: "n1" }] }]);
  });

  it("空闲后按顺序每次只发一条，本轮跑完再发下一条", () => {
    const { submit, render, queue } = setup(false);
    act(() => queue().enqueueOrSubmit("一"));
    act(() => queue().enqueueOrSubmit("二"));
    render(true);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenLastCalledWith("一", undefined);
    expect(queue().queuedMessages.map((item) => item.text)).toEqual(["二"]);
    render(false);
    expect(submit).toHaveBeenCalledTimes(1);
    render(true);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith("二", undefined);
  });

  it("撤回后的消息不会发送", () => {
    const { submit, render, queue } = setup(false);
    act(() => queue().enqueueOrSubmit("撤掉我"));
    act(() => queue().removeQueued(queue().queuedMessages[0].id));
    render(true);
    expect(submit).not.toHaveBeenCalled();
  });

  it("发送失败（宿主始终空闲）不会卡住队列", async () => {
    const { submit, render, queue } = setup(false, vi.fn((_text: string, _attachments?: unknown) => Promise.resolve()));
    act(() => queue().enqueueOrSubmit("一"));
    act(() => queue().enqueueOrSubmit("二"));
    render(true);
    await act(async () => { await Promise.resolve(); });
    expect(submit).toHaveBeenCalledTimes(2);
    expect(queue().queuedMessages).toEqual([]);
  });
});
