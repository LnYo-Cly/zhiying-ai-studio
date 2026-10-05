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

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("AgentPanelSlot 顶部关闭：同时收起桌面坞与移动 Sheet", async () => {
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
  const close = host.querySelector<HTMLButtonElement>('[aria-label="收起 Agent 面板"]');
  expect(close).toBeTruthy();
  act(() => close!.click());
  expect(setAgentOpen).toHaveBeenCalledWith(false);
  expect(setMobileAgentOpen).toHaveBeenCalledWith(false);
});
