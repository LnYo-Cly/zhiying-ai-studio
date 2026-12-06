/** @vitest-environment jsdom */

// Y3-PR2 裁决 #5：压缩在会话流里是分隔条（不是消息），成功可展开摘要，失败只给轻提示。
// 折叠原语是 @base-ui/react：面板展开为 data-open，触发器展开为 data-panel-open。

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { AgentCompactionDivider } from "./agent-compaction-divider";
import { AgentMessageParts } from "./agent-message-parts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

async function render(node: ReactElement): Promise<HTMLDivElement> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  await act(async () => {});
  return host;
}

function click(target: Element) {
  act(() => target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

test("分隔条文案给出压缩条数与保留条数，摘要默认折叠", async () => {
  const container = await render(
    <AgentCompactionDivider part={{ type: "compaction", summarizedItems: 42, keptItems: 8, summary: "## 目标\n拍一集雨夜追车" }} />,
  );
  expect(container.textContent).toContain("已压缩 42 条历史，保留最近 8 条");
  expect(container.querySelector("[data-open]")).toBeNull();
  expect(container.textContent).not.toContain("拍一集雨夜追车");
});

test("点击分隔条展开摘要正文", async () => {
  const container = await render(
    <AgentCompactionDivider part={{ type: "compaction", summarizedItems: 42, keptItems: 8, summary: "## 目标\n拍一集雨夜追车" }} />,
  );
  const trigger = container.querySelector("button");
  expect(trigger).toBeTruthy();
  click(trigger!);
  await act(async () => {});
  expect(trigger!.hasAttribute("data-panel-open")).toBe(true);
  expect(container.textContent).toContain("拍一集雨夜追车");
});

test("失败时只给一条轻提示，不出现压缩条数也不暴露原因", async () => {
  const container = await render(
    <AgentCompactionDivider part={{ type: "compaction", summarizedItems: 0, keptItems: 0, failed: true, reason: "provider_error" }} />,
  );
  const failed = container.querySelector('[data-compaction="failed"]');
  expect(failed?.getAttribute("role")).toBe("status");
  expect(failed?.className).toContain("text-accent-warning");
  expect(container.textContent).toContain("自动压缩未成功，建议新建会话");
  expect(container.textContent).not.toContain("已压缩");
  expect(container.textContent).not.toContain("provider_error");
  // 失败提示不是可展开控件：没有可以点出空摘要的假 affordance。
  expect(container.querySelector("button")).toBeNull();
});

test("消息 parts 渲染器把 compaction part 落到分隔条上", async () => {
  const container = await render(
    <AgentMessageParts parts={[{ type: "compaction", summarizedItems: 3, keptItems: 8, summary: "摘要" }]} />,
  );
  expect(container.querySelector('[data-compaction="done"]')).toBeTruthy();
  expect(container.textContent).toContain("已压缩 3 条历史");
});
