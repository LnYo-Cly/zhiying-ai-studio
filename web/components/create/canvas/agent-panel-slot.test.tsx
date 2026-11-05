/** @vitest-environment jsdom */

// AgentPanelSlot 顶部关闭的接线回归：桌面右缘坞与移动 Sheet 是两套开态，
// 关闭必须同时收起两者，否则窄屏点关闭后面板看起来没收起。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })),
  getAccessToken: vi.fn(() => null),
  ensureSession: vi.fn(async () => undefined),
}));

import { AgentPanelSlot } from "./agent-panel-slot";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)); });
}

/** 面板经 next/dynamic：冷启动 chunk 首次解析要数秒（本机实测约 5.5s），轮询到挂载为止。 */
async function waitForRendered(assert: () => void): Promise<void> {
  // 按时长等：满载时 chunk 转换远超固定 tick 数。
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    try {
      assert();
      return;
    } catch {
      await flush();
    }
  }
  assert();
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("AgentPanelSlot 顶部关闭：同时收起桌面坞与移动 Sheet", { timeout: 30000 }, async () => {
  const setAgentOpen = vi.fn();
  const setMobileAgentOpen = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <AgentPanelSlot
        pendingAskUser={null} pendingAsync={null} agentBusy={false} liveRun={null}
        handleAskUserAnswer={() => {}} agentMessages={[]} agentPreview={null} agentSnapshots={[]}
        agentTargetTitle={null} agentFocusToken={0} agentMentionItems={[]} agentSessions={[]}
        setAgentOpen={setAgentOpen} setMobileAgentOpen={setMobileAgentOpen} setFollowNodeId={() => {}}
        handleAgentSubmit={() => {}} applyAgentPreview={() => {}} rejectAgentPreview={() => {}}
        handleNewSession={() => {}} undoAgentOperation={() => {}} handleSelectSession={() => {}}
        modelCatalog={[]} currentModel="" handleSwitchModel={() => {}}
        selectedNodeId={null} workflow={{ projectId: "prj_test" }}
      />,
    );
  });
  let close: HTMLButtonElement | null = null;
  await waitForRendered(() => {
    close = host!.querySelector<HTMLButtonElement>('[aria-label="收起 Agent 面板"]');
    expect(close).toBeTruthy();
  });
  act(() => close!.click());
  expect(setAgentOpen).toHaveBeenCalledWith(false);
  expect(setMobileAgentOpen).toHaveBeenCalledWith(false);
});
