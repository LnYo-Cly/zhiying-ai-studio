/** @vitest-environment jsdom */
// 图片悬浮工具条动作串 → window 事件协议：transform|/view-create|/edit-prompt|。
import { afterEach, describe, expect, test, vi } from "vitest";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { dispatchMediaToolbarAction } from "./node-media-toolbar-actions";

function imageNode(assetIds?: string[]): WorkflowNode {
  return {
    id: "node_img" as WorkflowNode["id"],
    kind: "image",
    title: "图",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "image", assets: [] },
    box: { x: 0, y: 0, width: 350, height: 350 },
    status: "success",
    config: {},
    content: { kind: "image", url: "https://cdn/a.png", assetIds },
  };
}

const hooks = { onInpaint: () => undefined, onExpand: () => true };

function capture(type: string) {
  const seen: CustomEvent[] = [];
  const listener = (e: Event) => seen.push(e as CustomEvent);
  window.addEventListener(type, listener);
  return { seen, release: () => window.removeEventListener(type, listener) };
}

afterEach(() => vi.restoreAllMocks());

describe("dispatchMediaToolbarAction — 本地变换", () => {
  test("transform|slice|{…} → zhiying:image-transform 带解析后的参数", () => {
    const cap = capture("zhiying:image-transform");
    dispatchMediaToolbarAction(imageNode(), `transform|slice|${JSON.stringify({ cols: 3, rows: 3 })}`, hooks);
    expect(cap.seen).toHaveLength(1);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", op: "slice", params: { cols: 3, rows: 3 } });
    cap.release();
  });

  test("transform|crop 参数里 JSON 损坏 → params 空对象不抛错", () => {
    const cap = capture("zhiying:image-transform");
    dispatchMediaToolbarAction(imageNode(), "transform|crop|{broken", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", op: "crop", params: {} });
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 查看节点派生", () => {
  test("view-create|panorama|cylindrical → kind+projection 入 detail", () => {
    const cap = capture("zhiying:view-node-create");
    dispatchMediaToolbarAction(imageNode(), "view-create|panorama|cylindrical", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", kind: "panorama", projection: "cylindrical" });
    cap.release();
  });

  test("view-create|compare 无 projection", () => {
    const cap = capture("zhiying:view-node-create");
    dispatchMediaToolbarAction(imageNode(), "view-create|compare", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", kind: "compare", projection: undefined });
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 模型编辑（composer-edit 真链路）", () => {
  test("edit-prompt|relight 有资产 → composer-edit 预填提示词", () => {
    const cap = capture("zhiying:composer-edit");
    dispatchMediaToolbarAction(imageNode(["asset_1"]), "edit-prompt|relight", hooks);
    expect(cap.seen[0].detail.nodeId).toBe("node_img");
    expect(cap.seen[0].detail.sourceAssetIds).toEqual(["asset_1"]);
    expect(cap.seen[0].detail.preset).toContain("打光");
    cap.release();
  });

  test("edit-prompt|* 未知 key 静默拒绝", () => {
    const cap = capture("zhiying:composer-edit");
    dispatchMediaToolbarAction(imageNode(["asset_1"]), "edit-prompt|bogus", hooks);
    expect(cap.seen).toHaveLength(0);
    cap.release();
  });

  test("无资产 → canvas-banner 说明未入库，不发 composer-edit", () => {
    const edit = capture("zhiying:composer-edit");
    const banner = capture("zhiying:canvas-banner");
    dispatchMediaToolbarAction(imageNode(), "edit-prompt|relight", hooks);
    expect(edit.seen).toHaveLength(0);
    expect(banner.seen[0].detail.message).toContain("尚未入库");
    edit.release();
    banner.release();
  });
});
