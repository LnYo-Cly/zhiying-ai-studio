/** @vitest-environment jsdom */
// 三个查看类叶子的渲染态：空态、内容态、交互控件存在、事件派发。
// jsdom 不加载图片资源（onload/onerror 不触发），像素路径由 actions 测试覆盖。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { PanoramaNodeLeaf } from "./panorama-node-leaf";
import { ColorgradeNodeLeaf } from "./colorgrade-node-leaf";
import { CompareNodeLeaf } from "./compare-node-leaf";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  vi.restoreAllMocks();
});

function render(el: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(el));
  return container;
}

function viewNode(kind: "panorama" | "compare" | "colorgrade", data?: Record<string, unknown>): WorkflowNode {
  return {
    id: `node_${kind}` as WorkflowNode["id"],
    kind,
    title: kind,
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "image", assets: [] },
    box: { x: 0, y: 0, width: 360, height: 260 },
    status: "default",
    config: {},
    content: { kind, data },
  };
}

const noop = () => undefined;

describe("PanoramaNodeLeaf", () => {
  test("无源图 → 空态引导", () => {
    const host = render(<PanoramaNodeLeaf node={viewNode("panorama")} onTryAction={noop} />);
    expect(host.querySelector("[data-panorama-empty]")).not.toBeNull();
    expect(host.textContent).toContain("连接一张图片后查看全景");
  });

  test("有源图 → 视口 + 控制条（球面/缩放/复位/截图）", () => {
    const node = viewNode("panorama", { sourceUrls: ["https://cdn/a.png"], projection: "spherical", view: { yaw: 0.2, pitch: 0, zoom: 1.5 } });
    const host = render(<PanoramaNodeLeaf node={node} onTryAction={noop} />);
    expect(host.querySelector("[data-panorama-leaf]")).not.toBeNull();
    expect(host.querySelector("[data-panorama-leaf]")!.getAttribute("data-projection")).toBe("spherical");
    const controls = host.querySelector("[data-panorama-controls]")!;
    expect(controls.className).toContain("from-black/75");
    const slider = host.querySelector("input[type=range]")!;
    expect(slider.className).toContain("accent-white");
    expect(slider.className).not.toContain("accent-primary");
    const projBtn = host.querySelector("button[title='切换球面/柱面']")!;
    expect(projBtn.getAttribute("aria-label")).toContain("球面");
    expect(projBtn.classList.contains("focus-visible:ring-white/80")).toBe(true);
    expect(host.querySelector("button[title='截图回写为图片节点']")).not.toBeNull();
  });

  test("切换投影 → zhiying:view-node-patch 持久化", () => {
    const spy = vi.fn();
    window.addEventListener("zhiying:view-node-patch", spy);
    const node = viewNode("panorama", { sourceUrls: ["https://cdn/a.png"], projection: "spherical" });
    const host = render(<PanoramaNodeLeaf node={node} onTryAction={noop} />);
    const btn = host.querySelector("button[title='切换球面/柱面']")!;
    act(() => btn.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect((spy.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      nodeId: "node_panorama",
      patch: { projection: "cylindrical" },
    });
    window.removeEventListener("zhiying:view-node-patch", spy);
  });

  test("柱面态显示柱面标签", () => {
    const node = viewNode("panorama", { sourceUrls: ["https://cdn/a.png"], projection: "cylindrical" });
    const host = render(<PanoramaNodeLeaf node={node} onTryAction={noop} />);
    expect(host.querySelector("[data-panorama-leaf]")!.getAttribute("data-projection")).toBe("cylindrical");
    expect(host.querySelector("button[title='切换球面/柱面']")!.textContent).toBe("柱面");
  });
});

describe("ColorgradeNodeLeaf", () => {
  test("无源图 → 空态", () => {
    const host = render(<ColorgradeNodeLeaf node={viewNode("colorgrade")} onTryAction={noop} />);
    expect(host.querySelector("[data-colorgrade-empty]")).not.toBeNull();
  });

  test("有源图 → 四条滑杆 + 复位", () => {
    const node = viewNode("colorgrade", { sourceUrls: ["https://cdn/a.png"], params: { brightness: 20, hue: -30 } });
    const host = render(<ColorgradeNodeLeaf node={node} onTryAction={noop} />);
    expect(host.querySelector("[data-colorgrade-leaf]")).not.toBeNull();
    const sliders = host.querySelectorAll("input[type=range]");
    expect(sliders).toHaveLength(4);
    expect((sliders[0] as HTMLInputElement).value).toBe("20"); // brightness
    expect((sliders[3] as HTMLInputElement).value).toBe("-30"); // hue
    expect(host.textContent).toContain("复位");
    expect(host.textContent).toContain("已调整");
  });

  test("已输出 → 「已输出调色图」徽标避让左上状态徽并带磨砂底", () => {
    const node = viewNode("colorgrade", { sourceUrls: ["https://cdn/a.png"], outputUrl: "https://cdn/g.png" });
    const host = render(<ColorgradeNodeLeaf node={node} onTryAction={noop} />);
    const badge = host.querySelector("[data-colorgrade-output-badge]")!;
    expect(badge.textContent).toContain("已输出调色图");
    expect(badge.classList.contains("bottom-1.5")).toBe(true);
    expect(badge.classList.contains("top-1.5")).toBe(false);
    expect(badge.classList.contains("backdrop-blur-sm")).toBe(true);
  });
});

describe("CompareNodeLeaf", () => {
  test("无输入 → 空态", () => {
    const host = render(<CompareNodeLeaf node={viewNode("compare")} onTryAction={noop} />);
    expect(host.querySelector("[data-compare-empty]")).not.toBeNull();
  });

  test("双图 → 滑动对比 + 分割线 + 槽位标签避让左上状态徽", () => {
    const node = viewNode("compare", { sourceUrls: ["https://cdn/a.png", "https://cdn/b.png"], labels: ["甲", "乙"] });
    const host = render(<CompareNodeLeaf node={node} onTryAction={noop} />);
    const swipe = host.querySelector("[data-compare-swipe]")!;
    expect(swipe).not.toBeNull();
    expect(swipe.classList.contains("focus-visible:ring-canvas-emphasis")).toBe(true);
    expect(host.querySelectorAll("img").length).toBe(2);
    const labelA = host.querySelector("[data-compare-label='0']")!;
    const labelB = host.querySelector("[data-compare-label='1']")!;
    expect(labelA.textContent).toBe("甲");
    expect(labelA.classList.contains("bottom-1.5")).toBe(true);
    expect(labelA.classList.contains("top-1")).toBe(false);
    expect(labelA.classList.contains("backdrop-blur-sm")).toBe(true);
    expect(labelB.textContent).toBe("乙");
    expect(labelB.classList.contains("right-9")).toBe(true);
  });

  test("单图 → 提示再连一路，分割线不出现", () => {
    const node = viewNode("compare", { sourceUrls: ["https://cdn/a.png"] });
    const host = render(<CompareNodeLeaf node={node} onTryAction={noop} />);
    expect(host.querySelectorAll("img").length).toBe(1);
    expect(host.textContent).toContain("再连一路图片");
  });

  test("并排模式切换与亮色回退文案可读性", () => {
    const single = viewNode("compare", { sourceUrls: ["https://cdn/a.png"] });
    const singleHost = render(<CompareNodeLeaf node={single} onTryAction={noop} />);
    act(() => singleHost.querySelector("button[title='并排对比']")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const side = singleHost.querySelector("[data-compare-side]")!;
    expect(side.className).toContain("divide-x");
    const fallback = singleHost.querySelector("[data-compare-slot-error='1']")!;
    expect(fallback.className).toContain("text-ink-muted");
    expect(fallback.className).not.toContain("text-white/40");
  });
});
