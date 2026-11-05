/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { api } from "@/lib/auth/auth-client";
import type { MentionItem } from "@/components/canvas/mention-input";
import { workflowAssetIdOfNode } from "@/components/canvas/script/film-tab-rows";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { VideoPanel } from "./video-panel";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** 本用例断言的最小请求形状：沿用真实 `api` 的 options 类型，只裁枚判重身份相关的请求体。 */
type CanvasLooseReference = { id: string; assetId?: string; type: string; uri: string };
type CanvasGenerationBody = { referencePackage: { looseReferences: CanvasLooseReference[] } };
type CanvasGenerationOptions = NonNullable<Parameters<typeof api>[1]> & { body: CanvasGenerationBody };
type CanvasGenerationApi = (path: string, options: CanvasGenerationOptions) => Promise<{ taskId: string; status: string }>;

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<CanvasGenerationApi>(async () => ({ taskId: "gen_test", status: "queued" })),
}));

vi.mock("@/lib/auth/auth-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-client")>()),
  api: apiMock,
}));

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  apiMock.mockClear();
});

function addNode(workflow: WorkflowDocument, kind: "image" | "video", options: Parameters<typeof addWorkflowNode>[3] = {}) {
  const result = addWorkflowNode(workflow, kind, { x: 0, y: 0 }, options);
  return { workflow: result.workflow, nodeId: result.nodeId! };
}

function setTextarea(area: HTMLTextAreaElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(area, text);
  area.dispatchEvent(new Event("input", { bubbles: true }));
}

function buttonByText(scope: ParentNode, text: string) {
  return Array.from(scope.querySelectorAll("button")).find((button) => (button.textContent ?? "").includes(text)) ?? null;
}

function fire(target: Element, type: string) {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 }));
}

/** base-ui Select：mousedown 打开弹层（延迟挂载），option 需先 pointerdown 再 click 才提交。 */
async function chooseReference(trigger: Element, label: string) {
  await act(async () => { fire(trigger, "mousedown"); });
  let option: Element | null = null;
  // 按时长等弹层：满载时固定次数不够。
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !option) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    // 用 aria-controls 锁定本次打开的弹层，避免命中上一个已关闭弹层的残留节点。
    const listId = trigger.getAttribute("aria-controls");
    const popup = listId ? document.getElementById(listId)?.closest('[data-slot="select-content"]') : null;
    option = popup
      ? Array.from(popup.querySelectorAll('[data-slot="select-item"]')).find((item) => (item.textContent ?? "").includes(label)) ?? null
      : null;
  }
  if (!option) throw new Error(`select option not found: ${label} (expanded=${trigger.getAttribute("aria-expanded")})`);
  await act(async () => { fire(option, "pointerdown"); fire(option, "click"); });
}

describe("VideoPanel 画布引用请求构造", () => {
  test("loose reference 携带归属 assetId，节点 ID 仅作画布身份；无归属资产不带 assetId", async () => {
    let workflow = createEmptyWorkflow();
    const owned = addNode(workflow, "image", {
      title: "参考图甲",
      content: { kind: "image", url: "https://cdn.example/ref.png", assetIds: ["asset_ref_1"] } as WorkflowNode["content"],
    });
    workflow = owned.workflow;
    const bare = addNode(workflow, "image", {
      title: "参考图乙",
      content: { kind: "image", url: "https://cdn.example/bare.png" } as WorkflowNode["content"],
    });
    workflow = bare.workflow;
    const video = addNode(workflow, "video", { title: "目标视频" });
    workflow = video.workflow;

    const target = workflow.nodes.find((node) => node.id === video.nodeId)!;
    const mentionItems: MentionItem[] = workflow.nodes
      .filter((node) => node.id !== target.id)
      .map((node) => ({
        id: node.id,
        label: node.title,
        kind: node.kind,
        thumbnail: node.content?.kind === "image" ? (node.content.url ?? node.content.base64) : undefined,
      }));

    const onContentChange = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    container = host;
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <VideoPanel
          node={target}
          projectId="project_demo"
          onContentChange={onContentChange}
          mentionItems={mentionItems}
          assetIdOfNode={workflowAssetIdOfNode(workflow)}
        />,
      );
    });

    const area = host.querySelector("textarea") as HTMLTextAreaElement;

    // @ 引用真实画布节点（loose.uri 取该节点缩略图）
    await act(async () => { setTextarea(area, "镜头一 @"); });
    await act(async () => { buttonByText(host, "参考图甲")!.click(); });
    await act(async () => { setTextarea(area, "镜头一 @"); });
    await act(async () => { buttonByText(host, "参考图乙")!.click(); });
    await act(async () => { setTextarea(area, "镜头一 生成"); });

    // 引用槽位：甲=首帧参考，乙=尾帧参考（顺序即画布节点顺序）
    const triggers = Array.from(host.querySelectorAll('[data-slot="select-trigger"]'));
    await chooseReference(triggers[0], "首帧参考");
    await chooseReference(triggers[1], "尾帧参考");

    await act(async () => { buttonByText(host, "直接生成")!.click(); });

    expect(apiMock).toHaveBeenCalledTimes(1);
    const [path, options] = apiMock.mock.calls[0];
    expect(path).toBe("/api/v1/generation-tasks");

    const loose = options.body.referencePackage.looseReferences;
    expect(loose).toHaveLength(2);

    expect(loose[0].id).toBe(owned.nodeId);
    expect(loose[0].assetId).toBe("asset_ref_1");
    expect(loose[0].assetId).not.toBe(loose[0].id);
    expect(loose[0].type).toBe("first_frame");
    expect(loose[0].uri).toBe("https://cdn.example/ref.png");

    expect(loose[1].id).toBe(bare.nodeId);
    expect(loose[1].type).toBe("last_frame");

    // 线上形态：无归属资产的引用省略 assetId，后端因此保守 miss
    const wire = JSON.parse(JSON.stringify(options.body)) as CanvasGenerationBody;
    expect(wire.referencePackage.looseReferences[0].assetId).toBe("asset_ref_1");
    expect(wire.referencePackage.looseReferences[1]).not.toHaveProperty("assetId");

    expect(onContentChange).toHaveBeenCalledWith(expect.objectContaining({ kind: "video", taskId: "gen_test", status: "queued" }));
  });
});
