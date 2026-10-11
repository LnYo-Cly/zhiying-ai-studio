import { describe, expect, test } from "vitest";
import { isPanelDialogKind } from "./node-panel-registry";

// 契约来源：harness/context/product/canvas-agent-workspace.md §点击 dialog 分发表。
// 行为逐行对齐影策 project.tsx:1138 handleSelectedNodeClick（见 registry 注释）。
describe("点击 dialog 分发表：哪些 kind 单击开面板弹窗", () => {
  test("开弹窗：自有面板类型", () => {
    for (const kind of ["character", "scene", "config"]) {
      expect(isPanelDialogKind(kind), kind).toBe(true);
    }
  });

  test("不开弹窗：卡上即编辑器的 batch-table/skill/script，及各有既定行为的 kind", () => {
    // batch-table/skill/script 卡上就是编辑器（影策同款，且影策显式排除 batch-table；
    // script 单击只选中，完整面板走详情抽屉）；
    // art-critique 能力未接入；text/image/video/audio 走 composer 弹窗；
    // drawing 走绘图 modal；frame 是开合 toggle；director 走卡面工作台入口；
    // panorama 纯查看器；退役 kind 不弹窗。
    for (const kind of ["batch-table", "skill", "script", "art-critique", "text", "image", "video", "audio", "drawing", "frame", "director", "panorama", "shot", "frame-analysis", "smart-clip"]) {
      expect(isPanelDialogKind(kind), kind).toBe(false);
    }
  });

  test("空值安全", () => {
    expect(isPanelDialogKind(null)).toBe(false);
    expect(isPanelDialogKind(undefined)).toBe(false);
  });
});
