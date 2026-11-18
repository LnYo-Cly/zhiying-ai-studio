/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowDocument, type WorkflowNodeId, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import type { ProjectMember } from "@/lib/zhiying/project-members-api";
import { applyShotClaimPatch, type ShotClaimPatch } from "@/lib/zhiying/shot-claim";
import { StoryboardView } from "./storyboard-view";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function makeWorkflow(): WorkflowDocument {
  let workflow = createEmptyWorkflow();
  const add = (kind: WorkflowNodeKind, title: string, content?: NodeContent) => {
    const result = addWorkflowNode(workflow, kind as WorkflowNodeKind, { x: 0, y: 0 }, { title, content });
    workflow = result.workflow;
  };
  add("image", "图片节点", { kind: "image", urls: ["https://cdn.test/one.png", "https://cdn.test/two.png"], assetIds: ["asset_one", "asset_two"], width: 800, height: 600 });
  add("video", "视频节点", { kind: "video", videoUrl: "https://cdn.test/video.mp4", assetIds: ["asset_video"] });
  add("audio", "音频节点");
  add("text", "文本节点", { kind: "text", body: "雨夜里，主角回头。" });
  add("director", "导演台");
  return workflow;
}

describe("StoryboardView", () => {
  test("renders media columns and one card per node asset", () => {
    render();
    expect(document.querySelectorAll("[data-storyboard-column]")).toHaveLength(4);
    expect(document.querySelectorAll('[data-storyboard-column="image"] [data-storyboard-item]')).toHaveLength(2);
    expect(document.querySelector('[data-storyboard-column="audio"]')?.textContent).toContain("待确认后生成");
    expect(document.querySelector('[data-storyboard-column="text"]')?.textContent).toContain("雨夜里，主角回头。");
    expect(document.body.textContent).not.toContain("导演台");
  });

  test("numbers storyboard group items in group order", () => {
    const workflow = makeWorkflow();
    const image = workflow.nodes.find((node) => node.title === "图片节点");
    const video = workflow.nodes.find((node) => node.title === "视频节点");
    if (!image || !video) throw new Error("fixture nodes were not created");
    workflow.groups = [{ id: "g1", title: "分镜组", nodeIds: [video.id, image.id], collapsed: false, kind: "storyboard", order: [video.id, image.id] }];

    render({ workflow });
    expect(document.querySelector('[data-storyboard-column="video"] [data-storyboard-item]')?.textContent).toContain("镜头 1");
    expect(document.querySelector('[data-storyboard-column="image"] [data-storyboard-item]')?.textContent).toContain("镜头 2");
  });

  test("dispatches item-level add-to-chat and node detail actions", () => {
    const onAddToChat = vi.fn();
    const onOpenDetails = vi.fn();
    render({ onAddToChat, onOpenDetails });
    const imageItem = document.querySelector<HTMLElement>('[data-storyboard-column="image"] [data-storyboard-item]');
    expect(imageItem).not.toBeNull();
    act(() => imageItem?.querySelector<HTMLButtonElement>('button[aria-label^="添加到对话"]')?.click());
    expect(onAddToChat).toHaveBeenCalledWith(expect.objectContaining({ assetId: "asset_one", sourceIndex: 0 }));
    act(() => imageItem?.querySelector<HTMLButtonElement>('button[aria-label^="查看详情"]')?.click());
    expect(onOpenDetails).toHaveBeenCalledWith(expect.any(String));
  });
});

describe("StoryboardView 镜头认领与进度看板", () => {
  const currentUser = { userId: "u1", displayName: "小林" };
  const members: ProjectMember[] = [
    { userId: "u1", email: "lin@test.dev", displayName: "小林", role: "owner", createdAt: "" },
    { userId: "u2", email: "may@test.dev", displayName: "阿May", role: "editor", createdAt: "" },
    { userId: "u3", email: "view@test.dev", displayName: "旁观者", role: "viewer", createdAt: "" },
  ];

  test("有资产时顶部渲染筛选栏，计数按唯一节点去重", () => {
    render();
    const bar = document.querySelector("[data-storyboard-claim-bar]");
    expect(bar?.textContent).toContain("已认领 0 / 4");
    expect(bar?.textContent).toContain("已完成 0");
    // 图片节点有 2 张副本，仍只算 1 个镜头。
    expect(bar?.querySelector('[data-claim-status="todo"]')?.textContent).toContain("4");
    expect(bar?.querySelector('[data-claim-owner="all"]')).not.toBeNull();
  });

  test("未认领时可一键认领，并把待制作自动推进为制作中", () => {
    const onPatchShotClaim = vi.fn();
    const workflow = render({ currentUser, onPatchShotClaim });
    const row = claimRow(workflow, "图片节点");
    expect(row?.textContent).toContain("未认领");

    act(() => row?.querySelector<HTMLButtonElement>('[data-claim-action="take"]')?.click());
    expect(onPatchShotClaim).toHaveBeenCalledWith(expect.any(String), { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
  });

  test("本人认领后显示 @成员徽标与释放按钮", () => {
    const onPatchShotClaim = vi.fn();
    const workflow = render({ workflow: claimedWorkflow({ assigneeId: "u1", assigneeName: "小林", status: "in_progress" }), currentUser, onPatchShotClaim });
    const row = claimRow(workflow, "图片节点");
    expect(row?.textContent).toContain("@小林");
    expect(row?.querySelector('[data-claim-action="take"]')).toBeNull();

    act(() => row?.querySelector<HTMLButtonElement>('[data-claim-action="release"]')?.click());
    expect(onPatchShotClaim).toHaveBeenCalledWith(expect.any(String), { assigneeId: null, assigneeName: null });
  });

  test("成员下拉只列可认领成员，改选后按人指派", () => {
    const onPatchShotClaim = vi.fn();
    const workflow = render({ currentUser, members, onPatchShotClaim });
    const select = claimRow(workflow, "图片节点")?.querySelector<HTMLSelectElement>('select[aria-label="指派成员"]');
    expect(select).not.toBeNull();
    expect([...select!.options].map((option) => option.textContent)).toEqual(["未指派", "小林", "阿May"]);

    act(() => changeSelect(select!, "u2"));
    expect(onPatchShotClaim).toHaveBeenCalledWith(expect.any(String), { assigneeId: "u2", assigneeName: "阿May" });
  });

  test("进度下拉支持四态切换", () => {
    const onPatchShotClaim = vi.fn();
    const workflow = render({ currentUser, onPatchShotClaim });
    const select = claimRow(workflow, "视频节点")?.querySelector<HTMLSelectElement>('select[aria-label="镜头进度"]');
    expect([...select!.options].map((option) => option.value)).toEqual(["todo", "in_progress", "review", "done"]);

    act(() => changeSelect(select!, "review"));
    expect(onPatchShotClaim).toHaveBeenCalledWith(expect.any(String), { status: "review" });
  });

  test("归属与状态筛选生效，无匹配时给重置入口而不是「暂无媒体资产」", () => {
    const workflow = seedClaims();
    render({ workflow, currentUser });

    act(() => document.querySelector<HTMLButtonElement>('[data-claim-owner="mine"]')?.click());
    expect(cardNodeIds()).toEqual([nodeIdByTitle(workflow, "我的镜头")]);

    act(() => document.querySelector<HTMLButtonElement>('[data-claim-owner="unclaimed"]')?.click());
    expect(document.body.textContent).toContain("当前筛选下暂无匹配镜头");
    expect(document.body.textContent).not.toContain("暂无媒体资产");

    act(() => [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "重置筛选")?.click());
    expect(cardNodeIds()).toHaveLength(4);
  });

  test("状态筛选按四态收窄列内卡片", () => {
    const workflow = seedClaims();
    render({ workflow, currentUser });
    act(() => document.querySelector<HTMLButtonElement>('[data-claim-status="review"]')?.click());
    expect(cardNodeIds()).toEqual([nodeIdByTitle(workflow, "他人的镜头")]);
  });

  test("只读或锁定节点的认领操作被禁用", () => {
    const readOnlyWorkflow = render({ currentUser, members, readOnly: true });
    expect(claimRow(readOnlyWorkflow, "图片节点")?.querySelector<HTMLButtonElement>('[data-claim-action="take"]')?.disabled).toBe(true);

    act(() => root?.unmount());
    host?.remove();
    const locked = makeWorkflow();
    locked.nodes = locked.nodes.map((node) => (node.title === "图片节点" ? { ...node, locked: true } : node));
    render({ workflow: locked, currentUser, members });
    const row = claimRow(locked, "图片节点");
    expect(row?.querySelector<HTMLButtonElement>('[data-claim-action="take"]')?.disabled).toBe(true);
    expect(row?.querySelector<HTMLSelectElement>('select[aria-label="镜头进度"]')?.disabled).toBe(true);
  });

  function seedClaims(): WorkflowDocument {
    // 认领一律经真实写回 API 造，测试不自己编造 config JSON 形状。
    let workflow = makeWorkflow();
    workflow = claimNode(workflow, "图片节点", { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    workflow = claimNode(workflow, "视频节点", { assigneeId: "u2", assigneeName: "阿May", status: "review" });
    // 其余资产也已认领（他人已完成）：用于验证「未认领」筛选无匹配时不误报「暂无媒体资产」。
    workflow = claimNode(workflow, "音频节点", { assigneeId: "u2", assigneeName: "阿May", status: "done" });
    workflow = claimNode(workflow, "文本节点", { assigneeId: "u2", assigneeName: "阿May", status: "done" });
    return { ...workflow, nodes: workflow.nodes.map((node) => (node.title === "图片节点" ? { ...node, title: "我的镜头" } : node.title === "视频节点" ? { ...node, title: "他人的镜头" } : node)) };
  }
});

function claimedWorkflow(claim: ShotClaimPatch): WorkflowDocument {
  return claimNode(makeWorkflow(), "图片节点", claim);
}

function claimNode(workflow: WorkflowDocument, title: string, patch: ShotClaimPatch): WorkflowDocument {
  return applyShotClaimPatch(workflow, nodeIdByTitle(workflow, title), patch);
}

function claimRow(workflow: WorkflowDocument, title: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-storyboard-claim-row="${nodeIdByTitle(workflow, title)}"]`);
}

function nodeIdByTitle(workflow: WorkflowDocument, title: string): WorkflowNodeId {
  const node = workflow.nodes.find((item) => item.title === title);
  if (!node) throw new Error(`fixture node not found: ${title}`);
  return node.id;
}

function cardNodeIds(): string[] {
  return [...new Set([...document.querySelectorAll<HTMLElement>("[data-storyboard-item]")].map((item) => item.dataset.nodeId ?? ""))];
}

function changeSelect(select: HTMLSelectElement, value: string) {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function render(overrides: {
  onAddToChat?: (item: unknown) => void;
  onOpenDetails?: (nodeId: string) => void;
  workflow?: WorkflowDocument;
  currentUser?: { userId: string; displayName?: string; email?: string } | null;
  members?: readonly ProjectMember[];
  readOnly?: boolean;
  onPatchShotClaim?: (nodeId: string, patch: unknown) => void;
} = {}): WorkflowDocument {
  const workflow = overrides.workflow ?? makeWorkflow();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <StoryboardView
      workflow={workflow}
      onAddToChat={overrides.onAddToChat ?? (() => {})}
      onOpenDetails={overrides.onOpenDetails ?? (() => {})}
      currentUser={overrides.currentUser}
      members={overrides.members}
      readOnly={overrides.readOnly}
      onPatchShotClaim={overrides.onPatchShotClaim}
    />,
  ));
  return workflow;
}
