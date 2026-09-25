/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AgentSendAttachment, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { CanvasCommandBar } from "./canvas-command-bar";
import { attachRefTargets, commandBarMentionQuery, filterCommandBarRefs } from "./command-bar-refs";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  // jsdom 无 createObjectURL：贴图预览 stub 掉。
  URL.createObjectURL = vi.fn(() => "blob:mock-preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

const REF_ITEMS = [
  { id: "node_1", label: "镜头一", kind: "分镜", attachment: { kind: "node", nodeId: "node_1" } as AgentSendAttachment },
  { id: "ref_a1", label: "女主参考图", kind: "资产", attachment: { kind: "asset", assetId: "ref_a1" } as AgentSendAttachment },
];

function mountBar(props: Partial<Parameters<typeof CanvasCommandBar>[0]> = {}) {
  const onSubmit = props.onSubmit ?? vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <CanvasCommandBar onOpenAdd={vi.fn()} onSubmit={onSubmit} refItems={REF_ITEMS} {...props} />,
  ));
  return { onSubmit };
}

function input(): HTMLInputElement {
  return host!.querySelector<HTMLInputElement>('input[aria-label="画布命令输入"]')!;
}

function typeText(value: string) {
  const el = input();
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function keyDown(init: KeyboardEventInit) {
  act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })); });
}

function submitForm() {
  act(() => { host!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
}

test("@ 唤起引用选择器，Enter 选中落为 chip", () => {
  mountBar();
  typeText("帮我扩写 @镜");
  expect(host!.querySelector('[role="listbox"]')).toBeTruthy();
  const options = host!.querySelectorAll('[role="option"]');
  expect(options).toHaveLength(1);
  expect(options[0].textContent).toContain("@镜头一");

  keyDown({ key: "Enter" });
  expect(host!.querySelectorAll("[data-composer-chip]")).toHaveLength(1);
  // @query 段被吃掉，只剩正文。
  expect(input().value).toBe("帮我扩写 ");
  expect(host!.querySelector('[role="listbox"]')).toBeNull();
});

test("chip 引用随提交走 attachments，文本保留正文", () => {
  const { onSubmit } = mountBar();
  typeText("@镜");
  keyDown({ key: "Enter" });
  typeText("帮我扩写 ");
  submitForm();
  expect(onSubmit).toHaveBeenCalledWith("帮我扩写", [{ kind: "node", nodeId: "node_1" }]);
});

test("点选列表项同样落 chip", () => {
  mountBar();
  typeText("@女");
  const option = host!.querySelector<HTMLButtonElement>('[role="option"]')!;
  act(() => { option.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  expect(host!.querySelector("[data-composer-chip]")?.textContent).toContain("女主参考图");
});

test("Ctrl+V 贴图入草稿附件 chip，上传完成后随提交带出", async () => {
  const uploaded: AgentSendAttachment = { kind: "asset", assetId: "asset_p1" };
  const onUploadDraft = vi.fn(async () => uploaded);
  const { onSubmit } = mountBar({ onUploadDraft });

  const file = new File(["png"], "frame.png", { type: "image/png" });
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(paste, { clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }] } });
  act(() => { input().dispatchEvent(paste); });

  expect(onUploadDraft).toHaveBeenCalledWith(file);
  await act(async () => { await Promise.resolve(); });
  const chip = host!.querySelector("[data-command-bar-draft]");
  expect(chip?.textContent).toContain("frame.png");

  typeText("按这张图来");
  submitForm();
  expect(onSubmit).toHaveBeenCalledWith("按这张图来", [uploaded]);
});

test("粘贴上传失败：草稿 chip 被移除，不阻塞文本提交", async () => {
  const onUploadDraft = vi.fn(async () => { throw new Error("存储不可用"); });
  const { onSubmit } = mountBar({ onUploadDraft });

  const file = new File(["png"], "frame.png", { type: "image/png" });
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(paste, { clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }] } });
  act(() => { input().dispatchEvent(paste); });
  await act(async () => { await Promise.resolve(); });
  expect(host!.querySelector("[data-command-bar-draft]")).toBeNull();

  typeText("只发文本");
  submitForm();
  expect(onSubmit).toHaveBeenCalledWith("只发文本", undefined);
});

test("纯函数：@query 解析与候选过滤", () => {
  expect(commandBarMentionQuery("abc @镜")).toBe("镜");
  expect(commandBarMentionQuery("abc @")).toBe("");
  expect(commandBarMentionQuery("abc")).toBeNull();
  expect(commandBarMentionQuery("abc @镜 后")).toBeNull();
  expect(filterCommandBarRefs(REF_ITEMS, "女").map((item) => item.id)).toEqual(["ref_a1"]);
});

const MODELS: ModelCatalogItem[] = [
  { id: "m1", modality: "chat", providerId: "p1", protocol: "openai_chat_completions", displayName: "MiniMax M3", supportsVision: false, supportsTools: true, enabled: true, creditCost: 3 },
  { id: "m2", modality: "chat", providerId: "p1", protocol: "openai_chat_completions", displayName: "DeepSeek V4", supportsVision: false, supportsTools: true, enabled: true },
  { id: "m3", modality: "chat", providerId: "p2", protocol: "openai_chat_completions", displayName: "My Llama", supportsVision: false, supportsTools: true, enabled: true, metadata: { catalogScope: "user" } },
];

test("G1②：模型钮列目录项（官方/我的分组同 AgentPanel 规则），选中回调 onSwitchModel", () => {
  const onSwitchModel = vi.fn();
  mountBar({ models: MODELS, currentModel: "m1", onSwitchModel });

  const trigger = host!.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]')!;
  expect(trigger.textContent).toContain("MiniMax M3");

  act(() => { trigger.click(); });
  const popup = document.body.querySelector('[data-slot="popover-content"]')!;
  expect(popup).toBeTruthy();
  const labels = [...popup.querySelectorAll("section")].map((section) => section.getAttribute("aria-label"));
  expect(labels).toEqual(["官方模型", "我的模型"]);
  const items = [...popup.querySelectorAll("button")].map((button) => button.textContent ?? "");
  expect(items.some((text) => text.includes("MiniMax M3"))).toBe(true);
  expect(items.some((text) => text.includes("DeepSeek V4"))).toBe(true);
  expect(items.some((text) => text.includes("My Llama"))).toBe(true);

  const target = [...popup.querySelectorAll("button")].find((button) => button.textContent?.includes("DeepSeek V4"))!;
  act(() => { target.click(); });
  expect(onSwitchModel).toHaveBeenCalledWith("m2");
  // 选中即关（data-closed 期间节点仍留 DOM 跑退场动画）。
  expect(document.body.querySelector('[data-slot="popover-content"]')!.hasAttribute("data-closed")).toBe(true);
});

test("无模型目录时不渲染档位钮，提交链路不变", () => {
  const { onSubmit } = mountBar();
  expect(host!.querySelector('button[aria-label="选择模型"]')).toBeNull();
  typeText("只发文本");
  submitForm();
  expect(onSubmit).toHaveBeenCalledWith("只发文本", undefined);
});

test("attachRefTargets：命中节点/资产集的条目带出附件映射", () => {
  const items = [
    { id: "node_1", label: "镜头一", kind: "分镜" },
    { id: "ref_a1", label: "女主参考图", kind: "资产" },
    { id: "wb_1", label: "世界观", kind: "世界书" },
  ];
  const resolved = attachRefTargets(items, {
    nodeIds: new Set(["node_1"]),
    assetIds: new Set(["ref_a1"]),
  });
  expect(resolved[0].attachment).toEqual({ kind: "node", nodeId: "node_1" });
  expect(resolved[1].attachment).toEqual({ kind: "asset", assetId: "ref_a1" });
  expect(resolved[2].attachment).toBeUndefined();
});
