/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  addWorkflowNode,
  connectWorkflowNodes,
  createEmptyWorkflow,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences } from "./composer-reference-utils";
import { ComposerRichInput } from "./composer-rich-input";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function spawn(workflow: WorkflowDocument, kind: "text" | "image" | "video" | "audio", content?: WorkflowNode["content"]) {
  const result = addWorkflowNode(workflow, kind, { x: 0, y: 0 });
  const nodeId = result.nodeId as WorkflowNodeId;
  const nodes = result.workflow.nodes.map((node) => (node.id === nodeId && content ? { ...node, content } : node));
  return { workflow: { ...result.workflow, nodes }, nodeId };
}

/** 两图一文 → 视频节点，返回工作流与目标/边集合。 */
function buildFixture() {
  let workflow = createEmptyWorkflow();
  const image1 = spawn(workflow, "image", { kind: "image", url: "https://cdn/a.png", assetIds: ["asset_a"] } as WorkflowNode["content"]);
  workflow = image1.workflow;
  const image2 = spawn(workflow, "image", { kind: "image", url: "https://cdn/b.png", assetIds: ["asset_b"] } as WorkflowNode["content"]);
  workflow = image2.workflow;
  const text = spawn(workflow, "text", { kind: "text", body: "雨夜巷口的分镜脚本" } as WorkflowNode["content"]);
  workflow = text.workflow;
  const audio = spawn(workflow, "audio", { kind: "audio", audioUrl: "https://cdn/a.mp3", durationMs: 12400, assetIds: ["asset_c"] } as WorkflowNode["content"]);
  workflow = audio.workflow;
  const video = spawn(workflow, "video");
  workflow = video.workflow;
  const e1 = connectWorkflowNodes(workflow, image1.nodeId, video.nodeId, "reference"); workflow = e1.workflow;
  const e2 = connectWorkflowNodes(workflow, image2.nodeId, video.nodeId, "reference"); workflow = e2.workflow;
  const e3 = connectWorkflowNodes(workflow, text.nodeId, video.nodeId, "reference"); workflow = e3.workflow;
  const e4 = connectWorkflowNodes(workflow, audio.nodeId, video.nodeId, "reference"); workflow = e4.workflow;
  const target = workflow.nodes.find((node) => node.id === video.nodeId)!;
  const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
  return { workflow, target, nodes, edgeIds: { image1: e1.edgeId!, image2: e2.edgeId!, text: e3.edgeId!, audio: e4.edgeId! } };
}

describe("I 引用语法：引用卡数据", () => {
  test("卡片按入边顺序排列，token 按类型编号且带资产映射", () => {
    const { workflow, target, nodes } = buildFixture();
    const references = getIncomingComposerReferences(target, workflow.edges, nodes);

    expect(references.map((r) => r.tokenLabel)).toEqual(["图片1", "图片2", "文本1", "音频1"]);
    expect(references.map((r) => r.badgeLabel)).toEqual(["图1", "图2", "文1", "音1"]);
    // token → 资产映射（提交时经 draft.references 带出）
    expect(references[0].assetId).toBe("asset_a");
    expect(references[1].assetId).toBe("asset_b");
    expect(references[3].assetId).toBe("asset_c");
    // 内容预览：文本摘要 / 音频时长
    expect(references[2].textPreview).toBe("雨夜巷口的分镜脚本");
    expect(references[3].durationLabel).toBe("12s");
    expect(references[2].previewUrl).toBeUndefined();
  });

  test("视频源给时长徽标（生成设定秒数）", () => {
    let workflow = createEmptyWorkflow();
    const clip = spawn(workflow, "video", { kind: "video", thumbnailUrl: "https://cdn/t.png", settings: { durationSeconds: 8 } } as WorkflowNode["content"]);
    workflow = clip.workflow;
    const video = spawn(workflow, "video"); workflow = video.workflow;
    const connected = connectWorkflowNodes(workflow, clip.nodeId, video.nodeId, "reference");
    const target = connected.workflow.nodes.find((node) => node.id === video.nodeId)!;
    const nodes = new Map(connected.workflow.nodes.map((node) => [node.id, node]));
    const [reference] = getIncomingComposerReferences(target, connected.workflow.edges, nodes);
    expect(reference.tokenLabel).toBe("视频1");
    expect(reference.durationLabel).toBe("8s");
  });
});

describe("I 引用语法：行内 @token", () => {
  function mount(props: { initialPrompt?: string; edgeTokens?: { edgeId: string; nodeId: string; kind: string; label: string }[]; onTokenClick?: (t: { edgeId?: string; nodeId?: string }) => void; onPromptChange?: (t: string) => void }) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ComposerRichInput
          initialPrompt={props.initialPrompt ?? ""}
          placeholder="输入"
          mentionItems={[]}
          edgeTokens={props.edgeTokens}
          onPromptChange={props.onPromptChange ?? (() => undefined)}
          onSubmit={vi.fn()}
          onTokenClick={props.onTokenClick}
        />,
      );
    });
    return () => container!.querySelectorAll(".composer-mention");
  }

  const TOKEN = { edgeId: "edge_a", nodeId: "node_a", kind: "image", label: "图片1" };

  test("图片/音频/视频引用使用中性 chip，@ 文本和引用元数据保持不变", () => {
    const tokens = [
      TOKEN,
      { edgeId: "edge_audio", nodeId: "node_audio", kind: "audio", label: "音频1" },
      { edgeId: "edge_video", nodeId: "node_video", kind: "video", label: "视频1" },
    ];
    const mentions = mount({ edgeTokens: tokens });
    const chips = container!.querySelectorAll("[data-composer-chips] > span");
    expect(chips).toHaveLength(3);
    tokens.forEach((expected, index) => {
      const token = mentions().item(index) as HTMLElement;
      expect(token.textContent).toBe(`@${expected.label}`);
      expect(token.dataset.edgeId).toBe(expected.edgeId);
      expect(token.dataset.nodeId).toBe(expected.nodeId);
      expect(token.dataset.kind).toBe(expected.kind);
      expect(chips[index].classList).toContain("border-line");
      expect(chips[index].classList).toContain("bg-surface-card");
      expect(chips[index].classList).toContain("text-ink-muted");
      expect(chips[index].className).not.toContain("accent-");
    });
    const styles = [...container!.querySelectorAll("style")].map((style) => style.textContent).join("\n");
    expect(styles).not.toContain(".composer-mention::before");
  });

  test("已存 prompt 的 @图片1 重建为绑定 edgeId 的活 token", () => {
    const mentions = mount({ initialPrompt: "让 @图片1 里的角色跑起来", edgeTokens: [TOKEN] });
    const token = mentions().item(0) as HTMLElement;
    expect(token.dataset.edgeId).toBe("edge_a");
    expect(token.dataset.stale).toBeUndefined();
    expect(token.textContent).toContain("图片1");
    // 边 token 引用画布节点 → 携带 node 来源色（与 @ 面板行同色系）
    expect(token.dataset.mentionColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(token.style.getPropertyValue("--mention-color")).toBe(token.dataset.mentionColor);
  });

  test("对不上在档边的 @类型N 重建为失效 token（不静默删除用户文字）", () => {
    const mentions = mount({ initialPrompt: "保留 @图片9 这句话", edgeTokens: [] });
    const token = mentions().item(0) as HTMLElement;
    expect(token.dataset.stale).toBe("true");
    expect(token.textContent).toContain("图片9");
  });

  test("新增入边 → 文末补插对应 token，用户文字原样保留", () => {
    const seen: string[] = [];
    const mentions = mount({ initialPrompt: "先写一句", edgeTokens: [], onPromptChange: (t) => seen.push(t) });
    act(() => {
      root?.render(
        <ComposerRichInput
          initialPrompt="先写一句"
          placeholder="输入"
          mentionItems={[]}
          edgeTokens={[TOKEN]}
          onPromptChange={(t) => seen.push(t)}
          onSubmit={vi.fn()}
        />,
      );
    });
    const token = mentions().item(0) as HTMLElement;
    expect(token.dataset.edgeId).toBe("edge_a");
    const text = container!.querySelector("[data-composer-rich-editor]")!.textContent!;
    expect(text).toContain("先写一句");
    expect(text).toContain("图片1");
  });

  test("删除入边 → 对应 token 标失效，不重排、不删除", () => {
    const tokens = [TOKEN, { edgeId: "edge_b", nodeId: "node_b", kind: "image", label: "图片2" }];
    const mentions = mount({ initialPrompt: "", edgeTokens: tokens });
    expect(mentions().length).toBe(2);
    act(() => {
      root?.render(
        <ComposerRichInput
          initialPrompt=""
          placeholder="输入"
          mentionItems={[]}
          edgeTokens={[tokens[1]]}
          onPromptChange={() => undefined}
          onSubmit={vi.fn()}
        />,
      );
    });
    const stale = mentions().item(0) as HTMLElement;
    expect(stale.dataset.stale).toBe("true");
    expect(stale.textContent).toContain("图片1");
    const live = mentions().item(1) as HTMLElement;
    expect(live.dataset.stale).toBeUndefined();
    expect(live.textContent).toContain("图片2");
  });

  test("点击 token 回调带出 edgeId 与 nodeId", () => {
    const clicks: { edgeId?: string; nodeId?: string }[] = [];
    const mentions = mount({ initialPrompt: "@图片1", edgeTokens: [TOKEN], onTokenClick: (t) => clicks.push(t) });
    const token = mentions().item(0) as HTMLElement;
    act(() => {
      token.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(clicks).toEqual([{ edgeId: "edge_a", nodeId: "node_a" }]);
  });
});
