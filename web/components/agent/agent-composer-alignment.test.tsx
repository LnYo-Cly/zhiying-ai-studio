/** @vitest-environment jsdom */

// Agent Composer 对齐改造鉴别测试：
// ① `/` 快捷选择技能只绑定 chips，不触发提交；
// ② 已选技能 id 随后续 sendMessage 真实上行（selectedSkillIds）；
// ③ 停止按钮语义 = cancelRun(真实 runId)；
// ④ 上下文环无测量值时显「未测量」，有值显「已测量」；
// ⑤ 模型选择器官方/BYOK 分组、未就绪不可选、方向键导航、Escape 关层。

import { act, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

const agentApi = vi.hoisted(() => ({
  sendMessage: vi.fn(async () => ({
    message: { id: "msg_1", sessionId: "sess_1", role: "assistant", content: {}, createdAt: "" },
    run: { id: "run_1", sessionId: "sess_1", status: "running", triggerKind: "user_message", startedAt: "" },
    streamUrl: "/api/v1/studio/agent/runs/run_1/events",
  })),
  openSession: vi.fn(async () => ({ id: "sess_1" })),
  cancelRun: vi.fn(async () => undefined),
}));

vi.mock("@/lib/zhiying/studio-agent/client", () => ({
  listModels: vi.fn(async () => []),
  listSessions: vi.fn(async () => []),
  listMessages: vi.fn(async () => []),
  listPendingAskUser: vi.fn(async () => []),
  listPendingApprovals: vi.fn(async () => []),
  listPendingAsync: vi.fn(async () => null),
  getOpenRun: vi.fn(async () => null),
  openSession: agentApi.openSession,
  sendMessage: agentApi.sendMessage,
  cancelRun: agentApi.cancelRun,
}));
vi.mock("@/lib/zhiying/studio-agent/sse-client", () => ({ subscribeRunEvents: vi.fn(() => ({ close: vi.fn() })) }));
vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })), getAccessToken: vi.fn(() => null), ensureSession: vi.fn(async () => undefined) }));

import { api } from "@/lib/auth/auth-client";
import { AgentPanelComposer } from "./agent-panel-composer";
import { AgentContextMeter } from "./agent-context-meter";
import { AgentModelPicker } from "./agent-model-picker";
import { AgentSkillLibrary } from "./agent-skill-library";
import { MentionSuggestionPopover } from "./agent-composer-suggestions";
import { usePortalSkills } from "./agent-portal-skills";
import { useAgentSession } from "../create/hooks/use-agent-session";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const apiMock = vi.mocked(api);

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  apiMock.mockReset();
  apiMock.mockResolvedValue({ items: [], nextCursor: null, hasMore: false });
  agentApi.sendMessage.mockClear();
  agentApi.openSession.mockClear();
  agentApi.cancelRun.mockClear();
});

function mount(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => { root?.render(node); });
  return container;
}

async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

const workflow: WorkflowDocument = { schemaVersion: 1, projectId: "p1", title: "t", prompt: "", updatedAt: "", nodes: [], edges: [] } as WorkflowDocument;
const worldbook = { schemaVersion: 1, projectId: "p1", tone: "", style: "", hardRules: [], entries: [], updatedAt: "" } as WorldbookDocument;

function ComposerHarness({ onSelectSkill, onSubmit, onStop }: { onSelectSkill: (id: string, name: string) => void; onSubmit: () => void; onStop?: () => void }) {
  const [draft, setDraft] = useState(onStop ? "" : "/");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  return (
    <AgentPanelComposer
      draft={draft} mentions={[]} mentionSuggestions={[]}
      inputRef={inputRef} onDraftChange={setDraft} onTextareaKeyDown={() => {}} onMention={() => {}}
      onRemoveMention={() => {}} onSubmit={onSubmit} onDrop={() => {}}
      status={onStop ? "streaming" : undefined} onStop={onStop}
      onSelectSkill={onSelectSkill}
    />
  );
}

function SessionHarness({ capture }: { capture: { current: ReturnType<typeof useAgentSession> | null } }) {
  capture.current = useAgentSession({
    initialPrompt: "", initialSessionId: null, seedWorkflow: workflow, workflow,
    worldbook, selectedNodeId: null, currentModel: "model_a", setCurrentModel: () => {},
    setAgentPreview: () => {}, setBanner: () => {},
  });
  return null;
}

test("① `/` 快捷选技能：只调用 onSelectSkill，不提交消息", async () => {
  apiMock.mockResolvedValueOnce({ items: [{ id: "sk1", name: "拉片分镜", description: "分析影片", category: "分析" }], nextCursor: null, hasMore: false });
  const onSelectSkill = vi.fn();
  const onSubmit = vi.fn();
  mount(<ComposerHarness onSelectSkill={onSelectSkill} onSubmit={onSubmit} />);
  await settle();
  const option = document.querySelector<HTMLElement>('[data-skill-option="sk1"]');
  expect(option).toBeTruthy();
  act(() => { option!.click(); });
  expect(onSelectSkill).toHaveBeenCalledWith("sk1", "拉片分镜");
  expect(onSubmit).not.toHaveBeenCalled();
  expect(agentApi.sendMessage).not.toHaveBeenCalled();
});

test("技能建议打开后保留输入焦点，中文组词确认不选择技能", async () => {
  apiMock.mockResolvedValueOnce({ items: [{ id: "sk1", name: "拉片分镜", description: "分析影片" }], hasMore: false });
  const onSelectSkill = vi.fn();
  const onSubmit = vi.fn();
  const view = mount(<ComposerHarness onSelectSkill={onSelectSkill} onSubmit={onSubmit} />);
  const input = view.querySelector<HTMLTextAreaElement>("textarea")!;
  act(() => input.focus());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
  expect(document.activeElement).toBe(input);
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }));
  });
  expect(onSelectSkill).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
  expect(input.value).toBe("/");
  act(() => {
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle();
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect(input.value).toBe("/");
});

test("引用建议保留输入焦点，点击外部通知宿主关闭", async () => {
  const onDismiss = vi.fn();
  const view = mount(<>
    <input aria-label="引用输入" autoFocus />
    <MentionSuggestionPopover suggestions={[{ id: "node1", label: "分镜一", kind: "节点" }]} activeIndex={0} onPick={() => {}} onDismiss={onDismiss} anchor={null} />
  </>);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
  expect(document.activeElement).toBe(view.querySelector("input"));
  act(() => {
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle();
  expect(onDismiss).toHaveBeenCalled();
});

test("② 已选技能 id 随后续消息随 sendMessage 上行", async () => {
  const capture: { current: ReturnType<typeof useAgentSession> | null } = { current: null };
  mount(<SessionHarness capture={capture} />);
  await settle();
  act(() => { capture.current!.handleSelectSkill("sk1", "拉片分镜"); });
  expect(capture.current!.sessionSkills).toEqual([{ id: "sk1", name: "拉片分镜" }]);
  expect(agentApi.sendMessage).not.toHaveBeenCalled();
  await act(async () => { await capture.current!.handleAgentSubmit("帮我拉片"); });
  expect(agentApi.sendMessage).toHaveBeenCalledWith("sess_1", expect.objectContaining({ text: "帮我拉片", selectedSkillIds: ["sk1"] }));
});

test("③ 停止 = cancelRun（已发送请求的真实运行目标）", async () => {
  const capture: { current: ReturnType<typeof useAgentSession> | null } = { current: null };
  mount(<SessionHarness capture={capture} />);
  await settle();
  await act(async () => { await capture.current!.handleAgentSubmit("开始创作"); });
  expect(capture.current!.liveRun?.runId).toBe("run_1");
  await act(async () => { await capture.current!.handleCancelRun(); });
  expect(agentApi.cancelRun).toHaveBeenCalledWith("run_1");
  expect(capture.current!.liveRun).toBeNull();
});

test("运行过程中切模型或新建会话不会断开当前运行", async () => {
  const capture: { current: ReturnType<typeof useAgentSession> | null } = { current: null };
  mount(<SessionHarness capture={capture} />);
  await settle();
  await act(async () => { await capture.current!.handleAgentSubmit("开始创作"); });
  act(() => capture.current!.handleSwitchModel("another-model"));
  expect(capture.current!.studioSessionId).toBe("sess_1");
  expect(capture.current!.liveRun?.runId).toBe("run_1");
  await act(async () => { await capture.current!.handleNewSession(); });
  expect(capture.current!.studioSessionId).toBe("sess_1");
  expect(capture.current!.liveRun?.runId).toBe("run_1");
  expect(agentApi.cancelRun).not.toHaveBeenCalled();
});

test("发送清空草稿后，停止按钮仍可点击且不会再次提交", async () => {
  const onStop = vi.fn();
  const onSubmit = vi.fn();
  mount(<ComposerHarness onSelectSkill={() => {}} onSubmit={onSubmit} onStop={onStop} />);
  await settle();
  const stop = document.querySelector<HTMLButtonElement>('[aria-label="停止生成"]')!;
  expect(stop.disabled).toBe(false);
  act(() => { stop.click(); });
  expect(onStop).toHaveBeenCalledOnce();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("技能搜索在前一次请求未完成时接受新检索，旧结果不覆盖新结果", async () => {
  let skills: ReturnType<typeof usePortalSkills>;
  function SkillsHarness() { skills = usePortalSkills(); return null; }
  const pending: Array<(page: unknown) => void> = [];
  apiMock.mockImplementation(() => new Promise((resolve) => pending.push(resolve)) as never);
  mount(<SkillsHarness />);
  act(() => { skills.search("角色"); });
  const firstSignal = apiMock.mock.calls[0][1]?.signal;
  act(() => { skills.search("分镜"); });
  expect(apiMock).toHaveBeenCalledTimes(2);
  expect(firstSignal?.aborted).toBe(true);
  await act(async () => { pending[1]({ items: [{ id: "shot", name: "分镜" }], hasMore: false }); });
  await act(async () => { pending[0]({ items: [{ id: "role", name: "角色" }], hasMore: false }); });
  expect(skills!.skills.map((skill) => skill.id)).toEqual(["shot"]);
  expect(skills!.query).toBe("分镜");
});

test("④a 上下文环：无测量值显未测量", async () => {
  mount(<AgentContextMeter usedTokens={null} maxTokens={128000} />);
  act(() => { document.querySelector<HTMLElement>("[data-context-meter]")!.click(); });
  await settle();
  const popover = document.querySelector("[data-context-popover]")!;
  expect(popover.textContent).toContain("尚未测量");
  expect(popover.textContent).toContain("— Token");
  expect(popover.textContent).toContain("128K");
});

test("④b 上下文环：有测量值显已测量 + 真实数值", async () => {
  mount(<AgentContextMeter usedTokens={12345} maxTokens={128000} />);
  act(() => { document.querySelector<HTMLElement>("[data-context-meter]")!.click(); });
  await settle();
  const popover = document.querySelector("[data-context-popover]")!;
  expect(popover.textContent).toContain("已测量");
  expect(popover.textContent).toContain("12,345");
});

const catalog: ModelCatalogItem[] = [
  { id: "m1", modality: "chat", providerId: "agnes", protocol: "openai_chat_completions", displayName: "GPT 5", contextWindowTokens: 128000, supportsVision: true, supportsTools: true, enabled: true },
  { id: "m2", modality: "chat", providerId: "agnes", protocol: "openai_chat_completions", displayName: "GPT 5 mini", contextWindowTokens: 64000, supportsVision: false, supportsTools: true, enabled: true },
  { id: "m3", modality: "chat", providerId: "byok-openai", protocol: "openai_chat_completions", displayName: "Kimi K2", supportsVision: false, supportsTools: true, enabled: true, credentialReady: false, metadata: { catalogScope: "user" } },
];

test("官方与我的模型使用相同 providerId 时分别可达", async () => {
  const models: ModelCatalogItem[] = [
    catalog[0],
    { ...catalog[0], id: "user-model", displayName: "My GPT", credentialReady: true, metadata: { catalogScope: "user" } },
  ];
  const onSelect = vi.fn();
  mount(<AgentModelPicker models={models} currentModel="user-model" onSelect={onSelect} />);
  act(() => document.querySelector<HTMLElement>("[data-model-picker-trigger]")!.click());
  await settle();
  expect(document.querySelector('[data-model-item="user-model"]')).toBeTruthy();
  expect(document.querySelector('[data-model-item="m1"]')).toBeNull();
  const providers = [...document.querySelectorAll<HTMLElement>('[data-provider="agnes"]')];
  act(() => providers[0].click());
  await settle();
  expect(document.querySelector('[data-model-item="m1"]')).toBeTruthy();
  act(() => providers[1].click());
  await settle();
  act(() => document.querySelector<HTMLElement>('[data-model-item="user-model"]')!.click());
  expect(onSelect).toHaveBeenCalledWith("user-model");
});

test("⑤ 模型选择器：官方/我的模型分组、BYOK 未就绪不可选、方向键导航、Escape 关层", async () => {
  const onSelect = vi.fn();
  mount(<AgentModelPicker models={catalog} currentModel="m1" onSelect={onSelect} />);
  act(() => { document.querySelector<HTMLElement>("[data-model-picker-trigger]")!.click(); });
  await settle();
  const popover = document.querySelector("[data-model-picker]")!;
  expect(popover.textContent).toContain("官方渠道");
  expect(popover.textContent).toContain("我的模型");

  // 切到 BYOK 分组：凭据未就绪条目可见但不可选，行内给设置引导。
  act(() => { popover.querySelector<HTMLElement>('[data-provider="byok-openai"]')!.click(); });
  await settle();
  const disabledRow = popover.querySelector<HTMLElement>('[data-model-item="m3"]')!;
  expect(disabledRow.getAttribute("aria-disabled")).toBe("true");
  expect(disabledRow.textContent).toContain("凭据未就绪");

  // 回官方分组，方向键导航 + 点击选中后关层。
  act(() => { popover.querySelector<HTMLElement>('[data-provider="agnes"]')!.click(); });
  await settle();
  const items = [...popover.querySelectorAll<HTMLElement>('[data-model-item]')];
  expect(items.map((item) => item.getAttribute("data-model-item"))).toEqual(["m1", "m2"]);
  act(() => {
    items[0].focus();
    items[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  expect(document.activeElement).toBe(items[1]);
  act(() => { items[1].click(); });
  expect(onSelect).toHaveBeenCalledWith("m2");
  await settle();
  expect(document.querySelector("[data-model-picker-trigger]")?.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector("[data-model-picker][data-open]")).toBeNull();

  // 重开后 Escape 关层。
  act(() => { document.querySelector<HTMLElement>("[data-model-picker-trigger]")!.click(); });
  await settle();
  expect(document.querySelector("[data-model-picker]")).toBeTruthy();
  act(() => {
    document.querySelector<HTMLElement>("[data-model-picker]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
  expect(document.querySelector("[data-model-picker-trigger]")?.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector("[data-model-picker][data-open]")).toBeNull();
});

test("调整输入区高度手柄的方向键不回传画布（stopPropagation）", async () => {
  mount(<ComposerHarness onSelectSkill={() => {}} onSubmit={() => {}} />);
  await settle();
  const handle = document.querySelector<HTMLElement>("[data-composer-resize]")!;
  expect(handle).toBeTruthy();
  expect(handle.getAttribute("aria-valuenow")).toBe("124");
  const bubble = vi.fn();
  window.addEventListener("keydown", bubble);
  act(() => {
    handle.focus();
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
  });
  window.removeEventListener("keydown", bubble);
  // 高度按自身语义增长，但事件不再冒泡到 window（画布 nudge 监听处）。
  expect(handle.getAttribute("aria-valuenow")).toBe("136");
  expect(bubble).not.toHaveBeenCalled();
});

test("导演分身条移出主输入卡，常驻工具栏不再放「重新发送上一条」", async () => {
  const inputRef = { current: null as HTMLTextAreaElement | null };
  mount(
    <AgentPanelComposer
      draft="" mentions={[]} mentionSuggestions={[]}
      inputRef={inputRef} onDraftChange={() => {}} onTextareaKeyDown={() => {}}
      onMention={() => {}} onRemoveMention={() => {}} onSubmit={() => {}} onDrop={() => {}}
      directorBar={<div data-test-director>导演</div>}
    />,
  );
  await settle();
  expect(document.querySelector("[data-test-director]")).toBeTruthy();
  expect(document.querySelector('[data-slot="input-group"] [data-test-director]')).toBeNull();
  expect(document.querySelector('[title="重新发送上一条"]')).toBeNull();
});

test("技能库：卡片选择只绑定不提交，且无每卡直接执行入口", async () => {
  apiMock.mockResolvedValueOnce({ items: [{ id: "sk1", name: "拉片分镜", description: "分析影片", category: "分析" }], nextCursor: null, hasMore: false });
  const onToggleSkill = vi.fn();
  mount(<AgentSkillLibrary open onOpenChange={() => {}} selectedSkills={[]} onToggleSkill={onToggleSkill} />);
  await settle();
  expect(document.querySelector('[data-skill-card="sk1"]')).toBeTruthy();
  expect(document.querySelector("[data-skill-quick]")).toBeNull();
  expect(document.querySelector("[data-skill-close]")?.textContent).toContain("ESC");
  act(() => { document.querySelector<HTMLElement>('[data-skill-toggle="sk1"]')!.click(); });
  expect(onToggleSkill).toHaveBeenCalledWith(expect.objectContaining({ id: "sk1" }), true);
  expect(agentApi.sendMessage).not.toHaveBeenCalled();
});
