/** @vitest-environment jsdom */

import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNodeTemplate, isRetiredNodeKind, workflowNodeTemplates, WORKFLOW_NODE_KINDS, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { renderMiniPreview } from "./workflow-node-preview";
import { WorkflowNodeCard } from "./workflow-node-card";
import { canvasContextMenuItems } from "./canvas-context-menu-items";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};

function makeNode(kind: WorkflowNodeKind, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: 100, y: 100 }).workflow;
  return { ...workflow.nodes.at(-1)!, ...overrides };
}

const CARD_PROPS = {
  selected: false,
  visualState: "idle" as const,
  connectionDraft: null,
  inputConnectable: true,
  outputConnectable: true,
  canvasZoom: 1,
  onSelect: noop,
  onFocusAgent: noop,
  onPortClick: noop,
  onPortPointerDown: noop,
  onDragStart: noop,
  onResizeStart: noop,
  onTryAction: noop,
  onTitleRename: noop,
};

describe("D 节点外壳与状态语法", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test("文本/图片/视频/音频空态共用同一实现（data-node-empty）", () => {
    for (const kind of ["text", "image", "video", "audio"] as const) {
      const node = makeNode(kind);
      const template = getWorkflowNodeTemplate(kind);
      act(() => root.render(<div>{renderMiniPreview(node, template, noop)}</div>));
      const empty = host.querySelector("[data-node-empty]");
      expect(empty, `${kind} 应渲染统一空态`).toBeTruthy();
      // 尝试项上限 3 条；动作按钮走统一行样式。
      expect(empty!.querySelectorAll("button").length).toBeLessThanOrEqual(3);
    }
  });

  test("标题常显：无 hover 门控，带 data-node-title 与重命名入口", () => {
    const node = makeNode("image", { title: "分镜图" });
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    const titleBar = host.querySelector("[data-node-title]");
    expect(titleBar).toBeTruthy();
    expect(titleBar!.textContent).toContain("分镜图");
    // 标题条本体不再有 hover 门控（铅笔重命名钮自身的 hover 显现不受此约束）。
    expect(titleBar!.querySelector(":scope > .opacity-0")).toBeNull();
    expect(titleBar!.firstElementChild!.className).not.toContain("opacity-0");
    expect(host.querySelector('[aria-label="重命名节点"]')).toBeTruthy();
    // 虚线下划线已移除
    expect(titleBar!.innerHTML).not.toContain("decoration-dashed");
  });

  test("缩放分级 CSS：far 隐藏标题，mid/far 空态只留图标", () => {
    const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
    expect(css).toContain('[data-canvas-zoom-tier="far"] [data-node-title]');
    expect(css).toContain('[data-canvas-zoom-tier="mid"] [data-node-empty-actions]');
    expect(css).toContain('[data-canvas-zoom-tier="far"] [data-node-empty-actions]');
    // near 档不得隐藏标题
    expect(css).not.toContain('[data-canvas-zoom-tier="near"] [data-node-title]');
  });

  test("外壳：12px 圆角 + 1px 边框 + data-node-state；选中用 active-stroke", () => {
    const node = makeNode("text");
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    expect(host.querySelector("[data-node-card]")!.getAttribute("data-node-state")).toBe("idle");
    const article = host.querySelector("article")!;
    expect(article.className).toContain("rounded-[12px]");
    expect(article.className).not.toContain("border-2");
    expect(article.getAttribute("style")).toContain("var(--canvas-node-stroke)");
    expect(article.getAttribute("style")).toContain("var(--canvas-node-fill)");

    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} selected visualState="selected" />));
    expect(host.querySelector("[data-node-card]")!.getAttribute("data-node-state")).toBe("selected");
    expect(host.querySelector("article")!.getAttribute("style")).toContain("var(--canvas-node-active-stroke)");
  });

  test("错误态：右上角标 + 底部一行重试条，不整卡刷红", () => {
    const node = makeNode("image", { status: "error", errorDetails: "额度不足" });
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    expect(host.querySelector("[data-node-error-strip]")).toBeTruthy();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("额度不足");
    expect(host.querySelector('[aria-label="直接重试生成"]')).toBeTruthy();
    // 不允许整卡覆盖层；外壳不描红边。
    const article = host.querySelector("article")!;
    expect(article.className).not.toContain("accent-danger");
    expect(host.querySelector(".absolute.inset-0")).toBeNull();
  });

  test("状态徽标：loading/error 按 data-node-status 渲染并采用磨砂托底，旧标题角标已撤", () => {
    const loading = makeNode("image", { status: "generating" });
    act(() => root.render(<WorkflowNodeCard node={loading} {...CARD_PROPS} />));
    const loadingBadge = host.querySelector('[data-node-status="loading"]');
    expect(loadingBadge?.textContent).toContain("生成中");
    expect(loadingBadge?.getAttribute("style")).toContain("var(--color-surface-toolbar)");

    const failed = makeNode("image", { status: "error", errorDetails: "额度不足" });
    act(() => root.render(<WorkflowNodeCard node={failed} {...CARD_PROPS} />));
    expect(host.querySelector('[data-node-status="error"]')?.textContent).toContain("失败");
    expect(host.querySelector('[data-node-title] [aria-label="生成失败"]')).toBeNull();
  });

  test("内联重命名输入框与富文本行内代码具备明确边界，文本节点预留底部按钮安全区", () => {
    const textNode = makeNode("text", {
      title: "镜头说明",
      content: {
        kind: "text",
        body: "code",
        document: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "scene_01", marks: [{ type: "code" }] }] }],
        },
      },
    });
    act(() => root.render(<WorkflowNodeCard node={textNode} {...CARD_PROPS} />));
    expect(host.querySelector("[data-rich-text-preview]")?.className).toContain("pb-11");
    const inlineCode = host.querySelector("code")!;
    expect(inlineCode.className).toContain("bg-surface-input");
    expect(inlineCode.className).not.toContain("bg-surface-node");

    act(() => {
      host.querySelector<HTMLButtonElement>('[aria-label="重命名节点"]')!.click();
    });
    const renameInput = host.querySelector<HTMLInputElement>('input[aria-label="节点名称"]')!;
    expect(renameInput.className).toContain("border-line-strong");
    expect(renameInput.className).toContain("bg-surface-toolbar");
  });

  test("头条事件交回卡片：text-download 调 onDownloadText，他节点事件忽略", () => {
    const node = makeNode("text", { content: { kind: "text", body: "hello" } });
    let downloaded: WorkflowNode | null = null;
    act(() => root.render(
      <WorkflowNodeCard node={node} {...CARD_PROPS} onDownloadText={(n) => { downloaded = n; }} />,
    ));
    act(() => {
      window.dispatchEvent(new CustomEvent("zhiying:node-headbar-action", { detail: { nodeId: "other", action: "text-download" } }));
    });
    expect(downloaded).toBeNull();
    act(() => {
      window.dispatchEvent(new CustomEvent("zhiying:node-headbar-action", { detail: { nodeId: node.id, action: "text-download" } }));
    });
    expect(downloaded).toEqual(node);
  });
});

/** 构造退役 kind 节点：addWorkflowNode 只认白名单，这里直接覆写 kind（旧文档形态）。 */
function makeRetiredNode(kind: string, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const node = makeNode("text", overrides);
  return { ...node, kind: kind as WorkflowNode["kind"] };
}

describe("K 节点 kind 卫生", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test("每个白名单 kind 都渲出非空卡片（防 whitelist 里有渲染 null 的幽灵 kind）", () => {
    for (const kind of WORKFLOW_NODE_KINDS) {
      const node = makeNode(kind);
      act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
      expect(host.querySelector(`[data-node-id="${node.id}"]`), `${kind} 应渲染节点卡`).toBeTruthy();
      act(() => root.unmount());
      root = createRoot(host);
    }
  });

  test("退役 kind 渲染「已停用」兜底卡：可见、可选中、无端口不可连线", () => {
    for (const kind of ["shot", "frame-analysis"]) {
      const node = makeRetiredNode(kind, { title: `旧${kind}` });
      act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
      const card = host.querySelector(`[data-node-id="${node.id}"]`);
      expect(card, `${kind} 应渲染兜底卡而非消失`).toBeTruthy();
      expect(card!.textContent).toContain("已停用节点");
      expect(host.querySelector("[data-workflow-port]"), "退役节点不得出现端口").toBeNull();
      expect(host.querySelector('[aria-label="重命名节点"]'), "退役节点不可重命名").toBeNull();
      act(() => root.unmount());
      root = createRoot(host);
    }
  });

  test("退役节点右键菜单只剩定位与删除", () => {
    const items = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, nodeKind: "shot" });
    const ids = items.map((item) => item.id);
    expect(ids).toContain("locate");
    expect(ids).toContain("delete");
    expect(ids).not.toContain("expand");
    expect(ids).not.toContain("duplicate");
    expect(ids).not.toContain("lock");
  });

  test("场景节点：有 profile 出领域摘要，无 profile 是诚实空态", () => {
    const withProfile = makeNode("scene", {
      content: { kind: "scene", profile: { location: "天台", lighting: "冷光", mood: "压抑", timeOfDay: "夜晚", referenceImages: [] } },
    });
    act(() => root.render(<div>{renderMiniPreview(withProfile, getWorkflowNodeTemplate("scene"), noop)}</div>));
    const summary = host.querySelector("[data-profile-summary]");
    expect(summary?.textContent).toContain("天台");
    expect(summary?.textContent).toContain("冷光");

    const bare = makeNode("scene");
    act(() => root.render(<div>{renderMiniPreview(bare, getWorkflowNodeTemplate("scene"), noop)}</div>));
    expect(host.querySelector("[data-node-empty]")).toBeTruthy();
  });

  test("角色节点：无封面图时按 profile 出摘要，全空走统一空态而非假 image-grid", () => {
    const withProfile = makeNode("character", {
      content: { kind: "character", profile: { name: "林晚", appearance: "黑色短发", personality: "冷静", voiceRef: "", referenceImages: [] } },
    });
    act(() => root.render(<div>{renderMiniPreview(withProfile, getWorkflowNodeTemplate("character"), noop)}</div>));
    expect(host.querySelector("[data-profile-summary]")?.textContent).toContain("黑色短发");
    // 不再渲三格假占位。
    expect(host.querySelector(".grid-cols-3")).toBeNull();

    const bare = makeNode("character");
    act(() => root.render(<div>{renderMiniPreview(bare, getWorkflowNodeTemplate("character"), noop)}</div>));
    expect(host.querySelector("[data-node-empty]")).toBeTruthy();
  });

  test("草稿视频节点在标题条显示草稿徽标，角色/场景档案卡继承节点底色不下沉", () => {
    const draftVideo = makeNode("video", {
      title: "试拍镜头",
      content: { kind: "video", videoUrl: "https://cdn.example.test/draft.mp4", draft: true },
    });
    act(() => root.render(<WorkflowNodeCard node={draftVideo} {...CARD_PROPS} />));
    expect(host.querySelector("[data-node-title] [data-node-draft-badge]")?.textContent).toBe("草稿");
    // 卡内左上不再重复叠第二枚草稿标，避免压住左上状态徽标；右上保留「生成本编」入口
    expect(host.querySelector("[data-draft-badge]")).toBeNull();
    expect(host.querySelector("[data-draft-result]")?.textContent).toContain("生成本编");

    const scene = makeNode("scene", {
      content: { kind: "scene", profile: { location: "雨夜天台", lighting: "冷青霓虹", mood: "紧张", timeOfDay: "深夜", referenceImages: [] } },
    });
    act(() => root.render(<div>{renderMiniPreview(scene, getWorkflowNodeTemplate("scene"), noop)}</div>));
    const summary = host.querySelector("[data-profile-summary]");
    expect(summary?.className).toContain("bg-transparent");
    expect(summary?.className).not.toContain("bg-surface-deep");
    expect(summary?.textContent).toContain("雨夜天台");
    expect(summary?.textContent).toContain("深夜");
  });

  test("四角徽标自动避让多图角标、视频播放条、音频底栏与错误覆层", () => {
    const multiImage = makeNode("image", {
      content: { kind: "image", urls: ["https://cdn.example.test/1.png", "https://cdn.example.test/2.png"], assetIds: ["ast_1", "ast_2"] },
    });
    act(() => root.render(<WorkflowNodeCard node={multiImage} {...CARD_PROPS} />));
    // 多图已有可点「↗ 2张」角标，不再叠静态 count，且 storage 徽标左移避让
    expect(host.querySelector('[data-badge="count"]')).toBeNull();
    expect(host.querySelector('[data-badge-track="top-right"]')?.className).toContain("right-16");

    const video = makeNode("video", {
      tags: ["镜头1"],
      content: { kind: "video", videoUrl: "https://cdn.example.test/v.mp4", model: "kling-2", draft: true, assetIds: ["ast_v"] },
    });
    act(() => root.render(<WorkflowNodeCard node={video} {...CARD_PROPS} />));
    expect(host.querySelector('[data-badge-track="top-right"]')?.className).toContain("right-[84px]");
    expect(host.querySelector('[data-badge-track="bottom-left"]')?.className).toContain("bottom-9");

    const audio = makeNode("audio", {
      tags: ["配乐"],
      content: { kind: "audio", audioUrl: "https://cdn.example.test/a.mp3", durationMs: 45000, assetIds: ["ast_a"] },
    });
    act(() => root.render(<WorkflowNodeCard node={audio} {...CARD_PROPS} />));
    expect(host.querySelector('[data-badge="metric"]')).toBeNull();
    expect(host.querySelector('[data-badge-track="bottom-left"]')?.className).toContain("bottom-12");

    const failed = makeNode("text", {
      status: "error",
      errorDetails: "额度不足",
      tags: ["脚本"],
      content: { kind: "text", body: "正文" },
    });
    act(() => root.render(<WorkflowNodeCard node={failed} {...CARD_PROPS} />));
    expect(host.querySelector('[data-badge-track="top-right"]')?.className).toContain("right-10");
    expect(host.querySelector('[data-badge-track="bottom-left"]')?.className).toContain("bottom-10");

    // 导演节点头内已有 3D 徽标，不再叠第二枚悬浮 kindTag；分镜节点顶栏已有镜数，底角不遮挡末行输入框
    const director = makeNode("director");
    act(() => root.render(<WorkflowNodeCard node={director} {...CARD_PROPS} />));
    expect(host.querySelector('[data-badge="kind"]')).toBeNull();

    const script = makeNode("script", {
      content: {
        kind: "script",
        scenes: [{
          id: "sc_1",
          heading: "场 1",
          synopsis: "",
          body: "",
          characterRefs: [],
          shots: [{
            id: "sh_1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
            visual: "夜景", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
          }],
        }],
      },
    });
    act(() => root.render(<WorkflowNodeCard node={script} {...CARD_PROPS} />));
    expect(host.querySelector('[data-badge="metric"]')).toBeNull();
  });

  test("模板 kind 与白名单一致（组件侧负控：模板 ⇄ 白名单 ⇄ 渲染三者闭环）", () => {
    expect([...workflowNodeTemplates.map((t) => t.kind)].sort()).toEqual([...WORKFLOW_NODE_KINDS].sort());
    for (const node of [makeRetiredNode("shot"), makeRetiredNode("frame-analysis")]) {
      expect(isRetiredNodeKind(node.kind)).toBe(true);
    }
  });
});
