/** @vitest-environment jsdom */

// Agent Composer 对齐改造鉴别测试：
// ① `/` 快捷选择技能只绑定 chips，不触发提交；
// ② 已选技能 id 随后续 sendMessage 真实上行（selectedSkillIds）；
// ③ 停止按钮语义 = cancelRun(真实 runId)；
// ④ 上下文环无测量值时显「未测量」，有值显「已测量」；
// ⑤ 模型选择器官方/BYOK 分组、未就绪不可选、方向键导航、Escape 关层。

import { act, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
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
  deliverApproval: vi.fn(async () => ({
    ok: true,
    waitId: "wait_2",
    decision: "approve",
    run: { id: "run_2", sessionId: "sess_1", status: "running", triggerKind: "resume_approval", startedAt: "" },
    streamUrl: "/api/v1/studio/agent/runs/run_2/events",
  })),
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
  deliverApproval: agentApi.deliverApproval,
}));
vi.mock("@/lib/zhiying/studio-agent/sse-client", () => ({ subscribeRunEvents: vi.fn(() => ({ close: vi.fn() })) }));
vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })), getAccessToken: vi.fn(() => null), ensureSession: vi.fn(async () => undefined), getStoredUser: vi.fn(() => null) }));

import { api } from "@/lib/auth/auth-client";
import { AgentPanelComposer } from "./agent-panel-composer";
import type { AgentComposerHandle } from "./use-agent-composer-editor";
import { attachmentToken, mentionToken } from "./agent-composer-tokens";
import { AgentContextMeter } from "./agent-context-meter";
import { ModelPicker } from "../model-picker/model-picker";
import { AgentPermissionMenu } from "./agent-permission-menu";
import { AgentSkillLibrary } from "./agent-skill-library";
import { usePortalSkills } from "./agent-portal-skills";
import { useAgentSession } from "../create/hooks/use-agent-session";
import { useAgentPreview } from "../create/hooks/use-agent-preview";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentPermissionMode } from "@/lib/zhiying/studio-agent/types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// jsdom 未实现 scrollIntoView；cmdk 选中项变化时会调用以滚入视野。
Element.prototype.scrollIntoView = () => {};

// jsdom 的 Range/Element 未实现 getClientRects/getBoundingClientRect；
// ProseMirror 在 focus()/选区变化后 scrollToSelection→coordsAtPos 会调用它们。
// 与 components/canvas/rich-text-editor.test.tsx 同款桩：断言只在文档态上，不关心坐标。
beforeAll(() => {
  const emptyRect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  const emptyList = { item: () => null, length: 0 } as unknown as DOMRectList;
  Element.prototype.getClientRects = function getClientRects() { return emptyList; };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  const rangeCtor = globalThis.Range;
  if (rangeCtor?.prototype) {
    rangeCtor.prototype.getClientRects = function getClientRects() { return emptyList; };
    rangeCtor.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  }
});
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
  agentApi.deliverApproval.mockClear();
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
  const composerRef = useRef<AgentComposerHandle | null>(null);
  return (
    <AgentPanelComposer
      composerRef={composerRef}
      initialDraft={onStop ? "" : "/"}
      onSubmit={onSubmit} onDrop={() => {}}
      status={onStop ? "streaming" : undefined} onStop={onStop}
      onSelectSkill={onSelectSkill}
    />
  );
}

function SessionHarness({ capture }: { capture: { current: ReturnType<typeof useAgentSession> | null } }) {
  capture.current = useAgentSession({
    initialPrompt: "", initialSessionId: null, seedWorkflow: workflow, workflow,
    worldbook, selectedNodeId: null, currentModel: "model_a", setCurrentModel: () => {},
    setAgentPreview: () => {}, setBanner: () => {}, previewBusy: false,
  });
  return null;
}

type PreviewCapture = { setMode: (mode: AgentPermissionMode) => void; setPreview: (preview: AgentOperationPreview | null) => void };

function PreviewHarness({ capture }: { capture: { current: PreviewCapture | null } }) {
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(null);
  const [permissionMode, setPermissionMode] = useState<AgentPermissionMode>("request_approval");
  useAgentPreview({
    workflow, worldbook, agentPreview, setAgentPreview, selectedNodeId: null, setSelectedNodeId: () => {},
    studioSessionId: "sess_1", permissionMode, setPermissionMode,
    agentSnapshots: [], setAgentSnapshots: () => {}, setWorkflow: () => {}, setWorldbook: () => {},
    setAgentMessages: () => {}, setBanner: () => {}, setHighlightedNodeIds: () => {},
    scrollNodesIntoView: () => {}, readString: () => "", startRunStream: () => {},
    previewBusy: false, setPreviewBusy: () => {},
  });
  capture.current = { setMode: setPermissionMode, setPreview: setAgentPreview };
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
  const input = view.querySelector<HTMLElement>('[contenteditable="true"]')!;
  act(() => input.focus());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
  expect(document.activeElement).toBe(input);
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }));
  });
  expect(onSelectSkill).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
  expect(input.textContent).toBe("/");
  act(() => {
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle();
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect(input.textContent).toBe("/");
});

test("@ 引用 token 落在内容输入区内（与文字同一条编辑流），提交文本含 @label", async () => {
  const composerRef = { current: null as AgentComposerHandle | null };
  const onSubmit = vi.fn();
  const view = mount(
    <AgentPanelComposer
      composerRef={composerRef}
      initialDraft="改第三镜"
      mentionItems={[{ id: "n1", label: "分镜一", kind: "节点" }]}
      onSubmit={onSubmit}
      onDrop={() => {}}
    />,
  );
  await settle();
  const scroll = view.querySelector("[data-composer-scroll]")!;
  act(() => { composerRef.current!.addTokens([mentionToken({ id: "n1", label: "分镜一", kind: "节点" })]); });
  const token = scroll.querySelector(".composer-mention");
  expect(token?.textContent).toContain("@分镜一");
  // token 在滚动输入区内（contenteditable 里），而不是旧 header chip 行。
  expect(token?.closest('[contenteditable="true"]')).not.toBeNull();
  expect(view.querySelector("[data-composer-chip]")).toBeNull();
  // 快照：text 含行内 @label，mention 不产生结构化附件。
  const snap = composerRef.current!.snapshot();
  expect(snap.text).toContain("改第三镜");
  expect(snap.text).toContain("@分镜一");
  expect(snap.attachments).toEqual([]);
});

test("附件/Skill token 也内嵌在输入区，快照派生结构化附件且不进文本", async () => {
  const composerRef = { current: null as AgentComposerHandle | null };
  mount(
    <AgentPanelComposer
      composerRef={composerRef}
      initialDraft="贴图在这里"
      sessionSkills={[{ id: "sk1", name: "拉片分镜" }]}
      onSubmit={() => {}}
      onDrop={() => {}}
    />,
  );
  await settle();
  act(() => { composerRef.current!.addTokens([attachmentToken({ kind: "asset", assetId: "asset_1" }, "原图.png")]); });
  const tokens = [...document.querySelectorAll(".composer-mention")].map((el) => el.textContent);
  // attachment 与 skill 都以 @label·kind 形式内嵌在编辑器里。
  expect(tokens.join()).toContain("@原图.png·资产引用");
  expect(tokens.join()).toContain("@拉片分镜·Skill");
  const snap = composerRef.current!.snapshot();
  // 非 mention 角色不进入文本载荷（trim 后只剩正文）。
  expect(snap.text.trim()).toBe("贴图在这里");
  expect(snap.attachments).toEqual([{ kind: "asset", assetId: "asset_1" }]);
});

test("仅挂 Skill token 时发送键保持禁用，补正文后才可发送", async () => {
  const composerRef = { current: null as AgentComposerHandle | null };
  mount(
    <AgentPanelComposer
      composerRef={composerRef}
      sessionSkills={[{ id: "sk1", name: "拉片分镜" }]}
      onSubmit={() => {}}
      onDrop={() => {}}
    />,
  );
  await settle();
  // skill token 已内联在输入区，但不进文本、不派生附件 → 与 submitPrompt 判据一致，不可发送。
  expect(document.querySelector(".composer-mention")?.textContent).toContain("@拉片分镜");
  expect(composerRef.current!.snapshot().text.trim()).toBe("");
  expect(document.querySelector<HTMLButtonElement>("[data-submit-button]")!.disabled).toBe(true);
  act(() => { composerRef.current!.resetDraft("拉片一下", []); });
  await settle();
  expect(document.querySelector<HTMLButtonElement>("[data-submit-button]")!.disabled).toBe(false);
});

test("行内 token 作为整体删除，前后文字保留（原子节点）", async () => {
  const composerRef = { current: null as AgentComposerHandle | null };
  mount(
    <AgentPanelComposer
      composerRef={composerRef}
      initialDraft="前后文字"
      mentionItems={[{ id: "n1", label: "分镜一", kind: "节点" }]}
      onSubmit={() => {}}
      onDrop={() => {}}
    />,
  );
  await settle();
  act(() => { composerRef.current!.addTokens([mentionToken({ id: "n1", label: "分镜一", kind: "节点" })]); });
  expect(document.querySelector(".composer-mention")).toBeTruthy();
  // removeTokens = 删除 doc 里的节点（用户侧 X 删除与 Backspace 整删走同一 doc 机制）。
  act(() => { composerRef.current!.removeTokens(["n1"]); });
  expect(document.querySelector(".composer-mention")).toBeNull();
  const snap = composerRef.current!.snapshot();
  expect(snap.text).toContain("前后文字");
  expect(snap.text).not.toContain("分镜一");
});

test("Backspace 删行内 token 不留触发符 @（TipTap 默认会把 @ 写回正文）", async () => {
  const composerRef = { current: null as AgentComposerHandle | null };
  mount(
    <AgentPanelComposer
      composerRef={composerRef}
      onSubmit={() => {}}
      onDrop={() => {}}
    />,
  );
  await settle();
  act(() => { composerRef.current!.resetDraft("", [mentionToken({ id: "n1", label: "分镜一", kind: "节点" })]); });
  await settle();
  const ed = document.querySelector<HTMLElement>('[data-composer-scroll] [contenteditable="true"]')!;
  expect(ed.querySelector(".composer-mention")).toBeTruthy();
  act(() => { composerRef.current!.focus(); });
  act(() => {
    ed.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
  });
  await settle();
  expect(ed.querySelector(".composer-mention")).toBeNull();
  // 触发符若被写回正文，会随 text 载荷一起提交出去（实测曾提交 "@ 正文"）。
  expect(composerRef.current!.snapshot().text).toBe("");
});

test("② 已选技能 id 随后续消息随 sendMessage 上行", async () => {
  const capture: { current: ReturnType<typeof useAgentSession> | null } = { current: null };
  mount(<SessionHarness capture={capture} />);
  await settle();
  act(() => { capture.current!.handleSelectSkill("sk1", "拉片分镜"); });
  expect(capture.current!.sessionSkills).toEqual([{ id: "sk1", name: "拉片分镜" }]);
  expect(agentApi.sendMessage).not.toHaveBeenCalled();
  await act(async () => { await capture.current!.handleAgentSubmit("帮我拉片"); });
  // 空画布开局会拼 host 指令前缀（opening-plan-prompt），原文断言改包含匹配。
  expect(agentApi.sendMessage).toHaveBeenCalledWith("sess_1", expect.objectContaining({ text: expect.stringContaining("帮我拉片"), selectedSkillIds: ["sk1"] }));
});

test("⑦ 权限模式随后续消息随 sendMessage 上行（会话级真源）", async () => {
  const capture: { current: ReturnType<typeof useAgentSession> | null } = { current: null };
  mount(<SessionHarness capture={capture} />);
  await settle();
  expect(capture.current!.permissionMode).toBe("request_approval");
  act(() => { capture.current!.setPermissionMode("read_only"); });
  await act(async () => { await capture.current!.handleAgentSubmit("只看不动"); });
  expect(agentApi.openSession).toHaveBeenCalledWith(expect.objectContaining({ permissionMode: "read_only" }));
  expect(agentApi.sendMessage).toHaveBeenCalledWith("sess_1", expect.objectContaining({ permissionMode: "read_only" }));
});

test("⑧ 切到 auto 不会静默应用已在等待的提议；新提议才自动应用", async () => {
  const capture: { current: PreviewCapture | null } = { current: null };
  mount(<PreviewHarness capture={capture} />);
  await settle();
  const pending: AgentOperationPreview = { id: "prev_1", text: "改画布", operations: [], status: "pending", createdAt: "", waitId: "wait_1", toolName: "workspace_propose_ops" };
  act(() => { capture.current!.setPreview(pending); });
  await settle();
  expect(agentApi.deliverApproval).not.toHaveBeenCalled();
  act(() => { capture.current!.setMode("auto"); });
  await settle();
  expect(agentApi.deliverApproval).not.toHaveBeenCalled();
  act(() => { capture.current!.setPreview({ ...pending, id: "prev_2", waitId: "wait_2" }); });
  await settle();
  await settle();
  expect(agentApi.deliverApproval).toHaveBeenCalledWith("sess_1", "wait_2", expect.objectContaining({ decision: "approve" }));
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

test("④c 上下文环旁：本会话累计输入/输出/缓存命中/缓存写入", async () => {
  mount(<AgentContextMeter usedTokens={12345} maxTokens={128000} usage={{
    inputTokens: 210344, outputTokens: 12190, cacheReadTokens: 160220, cacheCreationTokens: null,
  }} />);
  act(() => { document.querySelector<HTMLElement>("[data-context-meter]")!.click(); });
  await settle();
  const usage = document.querySelector("[data-session-usage]")!;
  expect(usage.textContent).toContain("本会话累计");
  expect(usage.textContent).toContain("输入 210K");
  expect(usage.textContent).toContain("输出 12K");
  expect(usage.textContent).toContain("缓存命中 160K");
  expect(usage.textContent).toContain("缓存写入 —");
  expect(usage.textContent).toContain("服务商报告的缓存命中 token");
});

test("④d 上下文环旁：无累计测量值显「尚无测量值」", async () => {
  mount(<AgentContextMeter usedTokens={null} maxTokens={null} usage={null} />);
  act(() => { document.querySelector<HTMLElement>("[data-context-meter]")!.click(); });
  await settle();
  expect(document.querySelector("[data-session-usage]")!.textContent).toContain("尚无测量值");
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
  mount(<ModelPicker models={models} currentModel="user-model" onSelect={onSelect} />);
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
  mount(<ModelPicker models={catalog} currentModel="m1" onSelect={onSelect} />);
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

  // 回官方分组：cmdk 接管键盘（root 收焦点 → ↑↓ 移动选中 → Enter 选择并关层）。
  act(() => { popover.querySelector<HTMLElement>('[data-provider="agnes"]')!.click(); });
  await settle();
  const items = [...popover.querySelectorAll<HTMLElement>('[data-model-item]')];
  expect(items.map((item) => item.getAttribute("data-model-item"))).toEqual(["m1", "m2"]);
  const command = popover.querySelector<HTMLElement>("[cmdk-root]")!;
  expect(popover.contains(document.activeElement)).toBe(true);
  expect(items[0].getAttribute("data-checked")).toBe("true");
  expect(items[0].getAttribute("data-selected")).toBe("true");
  act(() => { command.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  expect(items[1].getAttribute("data-selected")).toBe("true");
  act(() => { command.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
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

test("⑤b 模型行运营字段：目录下发才渲染，缺失不出现占位/假 pill", async () => {
  const rich: ModelCatalogItem = {
    id: "rich", modality: "chat", providerId: "agnes", protocol: "openai_chat_completions",
    displayName: "Rich Model", supportsVision: true, supportsTools: true, enabled: true,
    creditCost: 8, channelCount: 3, providerDisplayName: "Agnes 聚合",
    providerBrandId: "openai",
    pricingPerMillionTokens: { input: 8, output: 16, unit: "credit" },
    opsTags: [
      { kind: "official", label: "官方" },
      { kind: "special-price", label: "特价", value: "5折" },
    ],
  };
  const bare: ModelCatalogItem = {
    id: "bare", modality: "chat", providerId: "agnes", protocol: "openai_chat_completions",
    displayName: "Bare Model", supportsVision: false, supportsTools: false, enabled: true,
  };
  mount(<ModelPicker models={[rich, bare]} currentModel="rich" onSelect={() => {}} />);
  act(() => { document.querySelector<HTMLElement>("[data-model-picker-trigger]")!.click(); });
  await settle();

  const richRow = document.querySelector<HTMLElement>('[data-model-item="rich"]')!;
  expect(richRow.textContent).toContain("3 个渠道 · Agnes 聚合");
  expect(richRow.textContent).toContain("官方");
  expect(richRow.textContent).toContain("特价 5折");
  expect(richRow.textContent).toContain("输入 8 · 输出 16 积分/百万 Token");
  expect(richRow.querySelector('img[src*="/api/model-logo?provider=openai"]')).toBeTruthy();

  // 阴性对照：无 opsTags/无 pricing/无渠道字段的行不出现假 pill 或占位文本。
  const bareRow = document.querySelector<HTMLElement>('[data-model-item="bare"]')!;
  expect(bareRow.textContent).not.toContain("渠道");
  expect(bareRow.textContent).not.toContain("百万 Token");
  // agnes 是 models.dev 上的真实 provider（图标真实存在）：命中图标集就渲染官方图标，
  // 缺 providerBrandId 时用 providerId 兜底；不在图标集的 provider 才回退首字母块，不算伪造。
  // 图标经同源 /api/model-logo 代理（长缓存），src 不再直连 models.dev。
  expect(bareRow.querySelector('img[src*="/api/model-logo?provider=agnes"]')).toBeTruthy();
  expect(bareRow.querySelectorAll(".rounded-full")).toHaveLength(0);
});

test("⑥ 权限菜单：三档单选（只读/请求审批/自动执行），选择回传模式", async () => {
  const onChange = vi.fn();
  mount(<AgentPermissionMenu mode="request_approval" onChange={onChange} />);
  act(() => { document.querySelector<HTMLElement>("[data-permission-menu]")!.click(); });
  await settle();
  const content = document.querySelector("[data-permission-menu-content]")!;
  const options = [...content.querySelectorAll<HTMLElement>("[data-permission-option]")];
  expect(options.map((option) => option.getAttribute("data-permission-option"))).toEqual(["read_only", "request_approval", "auto"]);
  expect(content.textContent).toContain("只读");
  expect(content.textContent).toContain("请求审批");
  expect(content.textContent).toContain("自动执行");
  act(() => { content.querySelector<HTMLElement>('[data-permission-option="read_only"]')!.click(); });
  expect(onChange).toHaveBeenCalledWith("read_only");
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
  mount(
    <AgentPanelComposer
      onSubmit={() => {}} onDrop={() => {}}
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
