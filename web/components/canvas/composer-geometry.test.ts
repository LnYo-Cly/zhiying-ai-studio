import { describe, expect, test } from "vitest";
import {
  COMPOSER_ANCHOR_GAP_SCREEN,
  COMPOSER_VIEWPORT_GUTTER,
  composerAnchorPoint,
} from "./composer-geometry";

const base = {
  nodeBox: { x: 500, y: 200, width: 200, height: 140 },
  pan: { x: 100, y: 50 },
  zoom: 1,
  viewportWidth: 1440,
  viewportHeight: 900,
  panelScreenWidth: 660,
  panelScreenHeight: 340,
};

describe("composerAnchorPoint", () => {
  test("默认落在节点正下方，中心对齐", () => {
    const p = composerAnchorPoint(base);
    // 节点中心屏幕 x = 100 + 600 = 700 → 世界 x = 600
    expect(p.x).toBe(600);
    expect(p.y).toBe(200 + 140 + COMPOSER_ANCHOR_GAP_SCREEN);
    expect(p.placement).toBe("below");
  });

  test("节点贴右缘时面板右缘钳进视口 gutter", () => {
    const p = composerAnchorPoint({ ...base, nodeBox: { ...base.nodeBox, x: 5000 } });
    const centerScreenX = p.x * base.zoom + base.pan.x;
    const rightEdge = centerScreenX + base.panelScreenWidth / 2;
    expect(rightEdge).toBeLessThanOrEqual(base.viewportWidth - COMPOSER_VIEWPORT_GUTTER + 0.001);
  });

  test("节点贴左缘时面板左缘不出视口", () => {
    const p = composerAnchorPoint({ ...base, pan: { x: -5000, y: 50 }, nodeBox: { ...base.nodeBox, x: 5000 } });
    const centerScreenX = p.x * base.zoom - 5000;
    const leftEdge = centerScreenX - base.panelScreenWidth / 2;
    expect(leftEdge).toBeGreaterThanOrEqual(COMPOSER_VIEWPORT_GUTTER - 0.001);
  });

  test("下方空间不足且上方够放 → 翻到节点上方", () => {
    // 节点顶屏幕 y=800；下沿 940 + gap + 340 > 900-16 放不下
    const p = composerAnchorPoint({ ...base, pan: { x: 100, y: 0 }, nodeBox: { ...base.nodeBox, y: 800 } });
    expect(p.placement).toBe("above");
    // 面板顶（世界 y）+ 屏高 = 面板底缘 = 节点顶 - gap
    expect(p.y).toBe(800 - COMPOSER_ANCHOR_GAP_SCREEN - base.panelScreenHeight);
  });

  test("上下都不够时面板顶贴视口内钳位（不裁出视口、允许盖节点）", () => {
    const p = composerAnchorPoint({ ...base, viewportHeight: 500 });
    expect(p.placement).toBe("below");
    // 面板顶屏幕 y 钳进 [gutter, vh - gutter - panelH]，底缘不越出视口
    const topScreen = p.y * base.zoom + base.pan.y;
    expect(topScreen).toBe(Math.max(COMPOSER_VIEWPORT_GUTTER, 500 - COMPOSER_VIEWPORT_GUTTER - base.panelScreenHeight));
    expect(topScreen + base.panelScreenHeight).toBeLessThanOrEqual(500 - COMPOSER_VIEWPORT_GUTTER + 0.001);
  });

  test("视口未测量退化到节点正下方", () => {
    const p = composerAnchorPoint({ ...base, viewportWidth: 0, viewportHeight: 0 });
    expect(p.x).toBe(600);
    expect(p.y).toBe(348);
    expect(p.placement).toBe("below");
  });

  test("非 1 缩放下屏幕间距换算正确", () => {
    // zoom=2：gap 8 屏幕 px = 4 世界单位
    const p = composerAnchorPoint({ ...base, zoom: 2, pan: { x: 0, y: 0 }, nodeBox: { x: 0, y: 0, width: 200, height: 140 } });
    expect(p.placement).toBe("below");
    expect(p.y).toBe(140 + COMPOSER_ANCHOR_GAP_SCREEN / 2);
  });
});
