/** @vitest-environment jsdom */

/**
 * 创建菜单与「空白双击」判定的回归。
 *
 * 空白双击唤出创建菜单此前只有浏览器人工证据；这里把两件事锁进单测：
 *  1) 双击落在浮层上不算空白（判空豁免）；
 *  2) 菜单数据源 CANVAS_CREATABLE_NODE_KINDS 与实际模板一一对应——
 *     缺模板的 kind 会在菜单里被静默过滤掉（这正是「命中 12/13」那类问题的成因）。
 */

import assert from "node:assert/strict";
import { test } from "vitest";

import { isRetiredNodeKind, workflowNodeTemplates, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { CANVAS_CREATABLE_NODE_KINDS } from "./canvas-types";
import { isCanvasFloatingOverlayTarget } from "../hooks/use-canvas-interactions";

/** 本轮对齐新增、且应当出现在创建菜单里的 12 个 kind（skill 是 creatable:false，不该出现）。 */
const EXPECTED_MENU_KINDS: WorkflowNodeKind[] = [
  "drawing", "frame", "markdown", "svg", "html", "panorama",
  "compare", "chart", "colorgrade", "media-conversion", "batch-table", "config",
];

// ---------- 双击判空豁免 ----------

test("落在浮层内的双击不算空白画布", () => {
  for (const attr of ["data-quick-connect-panel", "data-pile-gallery", "data-reference-pick-banner"]) {
    const panel = document.createElement("div");
    panel.setAttribute(attr, "");
    const inner = document.createElement("span");
    panel.append(inner);
    document.body.append(panel);
    assert.equal(isCanvasFloatingOverlayTarget(inner), true, `${attr} 内应豁免`);
    panel.remove();
  }
});

test("普通画布元素与空目标是空白双击（不豁免）", () => {
  const viewport = document.createElement("div");
  viewport.setAttribute("data-canvas-viewport", "");
  document.body.append(viewport);
  assert.equal(isCanvasFloatingOverlayTarget(viewport), false);
  assert.equal(isCanvasFloatingOverlayTarget(null), false);
  assert.equal(isCanvasFloatingOverlayTarget(window), false, "非 Element 目标不豁免");
  viewport.remove();
});

// ---------- 创建菜单数据源 ----------

test("创建菜单含全部 12 个新 kind", () => {
  for (const kind of EXPECTED_MENU_KINDS) {
    assert.ok(CANVAS_CREATABLE_NODE_KINDS.includes(kind), `菜单缺 ${kind}`);
  }
});

test("技能节点不进创建菜单（creatable:false，由技能库插入）", () => {
  assert.equal(CANVAS_CREATABLE_NODE_KINDS.includes("skill"), false);
});

test("已退役 kind 不进创建菜单", () => {
  for (const kind of CANVAS_CREATABLE_NODE_KINDS) {
    assert.equal(isRetiredNodeKind(kind), false, `退役 kind ${kind} 不应可创建`);
  }
});

test("每个可创建 kind 都有模板：否则会在菜单里被静默过滤掉", () => {
  const missing = CANVAS_CREATABLE_NODE_KINDS.filter(
    (kind) => !workflowNodeTemplates.some((template) => template.kind === kind),
  );
  assert.deepEqual(missing, [], `以下 kind 可创建但无模板，菜单会静默丢项：${missing.join("、")}`);
});

test("菜单项文案可搜索：每个可创建 kind 都有非空 label 与 menuHint", () => {
  for (const kind of CANVAS_CREATABLE_NODE_KINDS) {
    const template = workflowNodeTemplates.find((item) => item.kind === kind)!;
    assert.ok(template.label.trim().length > 0, `${kind} 缺 label`);
    assert.ok((template.menuHint ?? "").trim().length > 0, `${kind} 缺 menuHint，搜索会失效`);
  }
});
