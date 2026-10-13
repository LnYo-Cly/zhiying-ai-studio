import { describe, expect, it } from "vitest";
import { COMPOSER_ANCHOR_GAP, composerAnchorFor } from "./composer-geometry";

const VIEWPORT = { width: 1600, height: 900 };

describe("composerAnchorFor（节点下展开锚点）", () => {
  it("挂在节点底边中点下方 GAP 处，不翻转", () => {
    const anchor = composerAnchorFor({ x: 300, y: 100, width: 350, height: 200 }, 1, { x: 0, y: 0 }, VIEWPORT);
    expect(anchor).toEqual({ x: 475, y: 300 + COMPOSER_ANCHOR_GAP, flipped: false });
  });

  it("跟随缩放与平移", () => {
    const anchor = composerAnchorFor({ x: 100, y: 100, width: 200, height: 100 }, 2, { x: 50, y: -20 }, VIEWPORT);
    expect(anchor.x).toBe(450);
    expect(anchor.y).toBe(392);
    expect(anchor.flipped).toBe(false);
  });

  it("左右钳制在视口安全区内", () => {
    const left = composerAnchorFor({ x: -500, y: 100, width: 100, height: 100 }, 1, { x: 0, y: 0 }, VIEWPORT);
    expect(left.x).toBe(330 + 8);
    const right = composerAnchorFor({ x: 2000, y: 100, width: 100, height: 100 }, 1, { x: 0, y: 0 }, VIEWPORT);
    expect(right.x).toBe(1600 - 330 - 8);
  });

  it("下方空间不足时翻到节点上方", () => {
    const anchor = composerAnchorFor({ x: 100, y: 600, width: 350, height: 200 }, 1, { x: 0, y: 0 }, VIEWPORT, 660, 400);
    expect(anchor.flipped).toBe(true);
    expect(anchor.y).toBe(600 - COMPOSER_ANCHOR_GAP - 400);
  });

  it("上下都不够时贴顶部安全区", () => {
    const anchor = composerAnchorFor({ x: 100, y: 50, width: 350, height: 100 }, 1, { x: 0, y: 0 }, { width: 1600, height: 300 }, 660, 400);
    expect(anchor.flipped).toBe(true);
    expect(anchor.y).toBe(64);
  });

  it("窄视口下居中", () => {
    const anchor = composerAnchorFor({ x: 0, y: 100, width: 350, height: 100 }, 1, { x: 0, y: 0 }, { width: 500, height: 900 });
    expect(anchor.x).toBe(250);
  });
});
