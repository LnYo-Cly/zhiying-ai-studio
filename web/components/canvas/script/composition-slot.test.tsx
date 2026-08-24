/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { CompositionSlot } from "./composition-slot";

const imageOptions = [
  { id: "node_img_1", label: "机位-俯拍", url: "https://storage/cap.png", hasAsset: true },
  { id: "node_img_2", label: "未上传资产", hasAsset: false },
];
const directorCaptures = [
  { directorNodeId: "node_dir_1", directorTitle: "导演台", fileName: "capture-1.png", url: "data:image/png;base64,AAAA" },
];

test("空态：虚线构图参考槽 + Popover 触发器", () => {
  const html = renderToStaticMarkup(
    <CompositionSlot value={undefined} imageOptions={imageOptions} directorCaptures={directorCaptures} onPatch={() => undefined} />,
  );
  assert.ok(html.includes('data-shot-composition="empty"'));
  assert.ok(html.includes("构图参考"));
  assert.ok(html.includes('aria-label="添加构图参考"'));
});

test("已选：48px 缩略 + 来源名 + 清除按钮", () => {
  const html = renderToStaticMarkup(
    <CompositionSlot value="node_img_1" imageOptions={imageOptions} directorCaptures={[]} onPatch={() => undefined} />,
  );
  assert.ok(html.includes('data-shot-composition="node_img_1"'));
  assert.ok(html.includes("https://storage/cap.png"));
  assert.ok(html.includes("机位-俯拍"));
  assert.ok(html.includes('aria-label="清除构图参考"'));
});

test("dangling：引用节点已删 → 失效灰槽，仍可清除，不炸", () => {
  const html = renderToStaticMarkup(
    <CompositionSlot value="node_gone" imageOptions={imageOptions} directorCaptures={[]} onPatch={() => undefined} />,
  );
  assert.ok(html.includes('data-shot-composition="node_gone"'));
  assert.ok(html.includes("引用已失效"));
  assert.ok(html.includes('aria-label="清除构图参考"'));
});
