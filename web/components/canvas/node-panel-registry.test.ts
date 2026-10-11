import { describe, expect, test } from "vitest";
import { isPanelDialogKind } from "./node-panel-registry";

// 契约来源：harness/context/product/canvas-agent-workspace.md §点击 dialog 分发表。
describe("点击 dialog 分发表：哪些 kind 单击开面板弹窗", () => {
  test("「各自有面板」的 kind 全部开弹窗", () => {
    for (const kind of ["character", "scene", "script", "batch-table", "skill", "config", "art-critique"]) {
      expect(isPanelDialogKind(kind), kind).toBe(true);
    }
  });

  test("有既定行为的 kind 不开面板弹窗", () => {
    // text/image/video/audio 走 composer 弹窗；drawing 走绘图 modal；
    // frame 是开合 toggle；director 走卡面工作台入口；panorama 纯查看器；
    // 退役 kind 不弹窗。这些都不该落进面板弹窗。
    for (const kind of ["text", "image", "video", "audio", "drawing", "frame", "director", "panorama", "shot", "frame-analysis", "smart-clip"]) {
      expect(isPanelDialogKind(kind), kind).toBe(false);
    }
  });

  test("空值安全", () => {
    expect(isPanelDialogKind(null)).toBe(false);
    expect(isPanelDialogKind(undefined)).toBe(false);
  });
});
