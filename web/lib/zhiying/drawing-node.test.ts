import assert from "node:assert/strict";
import { describe, test } from "vitest";

import {
  drawingSummary,
  emptyDrawingDocument,
  isDrawingEmpty,
  parseDrawingSnapshot,
  pngDataUrl,
  readDrawingDocument,
  serializeDrawingSnapshot,
  toDrawingNodeContent,
} from "./drawing-node";

describe("isDrawingEmpty", () => {
  test("缺省与零图形文档视为空", () => {
    assert.equal(isDrawingEmpty(null), true);
    assert.equal(isDrawingEmpty(undefined), true);
    assert.equal(isDrawingEmpty(emptyDrawingDocument()), true);
    assert.equal(isDrawingEmpty({ shapeCount: 0, pageCount: 1 }), true);
  });

  test("有图形即非空（无预览也算内容态）", () => {
    assert.equal(isDrawingEmpty({ shapeCount: 3, pageCount: 1 }), false);
  });
});

describe("drawingSummary", () => {
  test("汇总图形数与页数", () => {
    assert.equal(drawingSummary({ shapeCount: 3, pageCount: 2 }), "3 个图形 · 2 个页面");
    assert.equal(drawingSummary(emptyDrawingDocument()), "0 个图形 · 0 个页面");
  });
});

describe("snapshot 序列化往返", () => {
  test("serialize → parse 还原对象", () => {
    const snapshot = { store: { "shape:1": { id: "shape:1", typeName: "shape" } }, schema: {} };
    const raw = serializeDrawingSnapshot(snapshot);
    assert.equal(typeof raw, "string");
    assert.deepEqual(parseDrawingSnapshot(raw), snapshot);
  });

  test("非法输入返回 null", () => {
    assert.equal(parseDrawingSnapshot(undefined), null);
    assert.equal(parseDrawingSnapshot(""), null);
    assert.equal(parseDrawingSnapshot("not-json"), null);
    assert.equal(parseDrawingSnapshot("42"), null);
    assert.equal(serializeDrawingSnapshot(undefined), undefined);
    assert.equal(serializeDrawingSnapshot(null), undefined);
  });
});

describe("pngDataUrl", () => {
  test("包装 base64 为 png data URL", () => {
    assert.equal(pngDataUrl("aGk="), "data:image/png;base64,aGk=");
  });
});

describe("readDrawingDocument", () => {
  test("读完整载荷", () => {
    const doc = readDrawingDocument({ snapshot: "{}", previewUrl: "data:image/png;base64,x", shapeCount: 5, pageCount: 2 });
    assert.deepEqual(doc, { snapshot: "{}", previewUrl: "data:image/png;base64,x", shapeCount: 5, pageCount: 2 });
  });

  test("缺字段按 0/undefined 兜底", () => {
    assert.deepEqual(readDrawingDocument({}), { snapshot: undefined, previewUrl: undefined, shapeCount: 0, pageCount: 0 });
    assert.equal(readDrawingDocument({ shapeCount: "x", pageCount: null })?.shapeCount, 0);
  });

  test("非对象载荷返回 null", () => {
    assert.equal(readDrawingDocument(undefined), null);
    assert.equal(readDrawingDocument("drawing"), null);
    assert.equal(readDrawingDocument(7), null);
  });
});

describe("toDrawingNodeContent", () => {
  test("产出 drawing 分支 content，空值不落键", () => {
    const content = toDrawingNodeContent({ shapeCount: 2, pageCount: 1 });
    assert.equal(content.kind, "drawing");
    assert.deepEqual(content.kind === "drawing" ? content.data : {}, { shapeCount: 2, pageCount: 1 });
  });

  test("写回 → 读回字段守恒", () => {
    const doc = { snapshot: "{}", previewUrl: "data:image/png;base64,x", shapeCount: 4, pageCount: 1 };
    const content = toDrawingNodeContent(doc);
    const restored = content.kind === "drawing" ? readDrawingDocument(content.data) : null;
    assert.deepEqual(restored, doc);
  });
});
