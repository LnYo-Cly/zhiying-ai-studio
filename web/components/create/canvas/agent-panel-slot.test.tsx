/** @vitest-environment jsdom */

// AgentPanelSlot 顶部关闭的接线回归：桌面右缘坞与移动 Sheet 是两套开态，
// 关闭必须同时收起两者，否则窄屏点关闭后面板看起来没收起。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })),
  getAccessToken: vi.fn(() => null),
  ensureSession: vi.fn(async () => undefined),
}));

import { AgentPanelSlot } from "./agent-panel-slot";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// AgentPanelSlot 的 CanvasAgentPanel 走 next/dynamic。全量并行时 vite 首次
// 转换该 chunk 及其整条静态依赖链（agent-panel / tiptap / AI Elements 等）可耗数秒，
// 若落在断言等待窗口里就会假红。这里在断言前先把整条链转换+求值完，
// 让渲染阶段的 dynamic import 直接命中已缓存模块；等待窗口只负责 React.lazy 调度。
beforeAll(async () => {
  await import("./canvas-agent-panel");
}, 60000);

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)); });
}

/** chunk 已在 beforeAll 预热；这里只等 React.lazy 的异步解析与 act 内的重渲染。 */
async function waitForRendered(assert: () => void): Promise<void> {
  const deadline = Date.now() + 5000;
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

test("在画布定位：非 workflow 视图先切回 workflow，再平移选中节点", { timeout: 30000 }, async () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const nodeId = created.nodeId!;
  const locateNode = vi.fn();
  const setWorkspaceView = vi.fn();
  const messages = [{
    id: "msg_tool", role: "assistant" as const, text: "",
    parts: [{ type: "tool" as const, toolName: "request_generation", callId: "call_1", state: "finished" as const, ok: true, result: { ok: true, createdNodeIds: [nodeId] } }],
  }];

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <AgentPanelSlot
        pendingAskUser={null} pendingAsync={null} agentBusy={false} liveRun={null}
        handleAskUserAnswer={() => {}} agentMessages={messages} agentPreview={null} agentSnapshots={[]}
        agentTargetTitle={null} agentFocusToken={0} agentMentionItems={[]} agentSessions={[]}
        setAgentOpen={() => {}} setMobileAgentOpen={() => {}} setFollowNodeId={() => {}}
        handleAgentSubmit={() => {}} applyAgentPreview={() => {}} rejectAgentPreview={() => {}}
        handleNewSession={() => {}} undoAgentOperation={() => {}} handleSelectSession={() => {}}
        modelCatalog={[]} currentModel="" handleSwitchModel={() => {}}
        selectedNodeId={null} workflow={{ ...created.workflow, projectId: "prj_test" }}
        workspaceView="editing" locateNode={locateNode} setWorkspaceView={setWorkspaceView}
      />,
    );
  });

  let trigger: HTMLButtonElement | null = null;
  await waitForRendered(() => {
    trigger = Array.from(host!.querySelectorAll<HTMLButtonElement>("button"))
      .find((button) => button.textContent?.includes("request_generation")) ?? null;
    expect(trigger).toBeTruthy();
  });
  act(() => trigger!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));

  let locate: HTMLButtonElement | null = null;
  await waitForRendered(() => {
    locate = host!.querySelector<HTMLButtonElement>(`[data-tool-locate-node="${nodeId}"]`);
    expect(locate).toBeTruthy();
  });

  act(() => locate!.click());
  expect(setWorkspaceView).toHaveBeenCalledWith("workflow");
  expect(locateNode).toHaveBeenCalledWith(nodeId);
});
