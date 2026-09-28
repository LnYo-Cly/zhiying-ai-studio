import { describe, expect, it } from "vitest";

import {
  applyAutolink,
  autolinkAliases,
  autolinkTokenLabel,
  findAutolinkMatchAtCursor,
  scanAutolink,
  type AutolinkReference,
} from "./autolink";

const img1: AutolinkReference = { id: "n1", nodeId: "n1", kind: "image", title: "角色定妆照", ordinal: 1 };
const img2: AutolinkReference = { id: "n2", nodeId: "n2", kind: "image", title: "夜景", ordinal: 2 };
const vid1: AutolinkReference = { id: "n3", nodeId: "n3", kind: "video", title: "开场镜头", ordinal: 1 };
const audio1: AutolinkReference = { id: "n4", nodeId: "n4", kind: "audio", title: "主题曲", ordinal: 1 };

describe("autolinkAliases", () => {
  it("生成图N/图片N/imageN/裸序号/标题别名", () => {
    const aliases = autolinkAliases(img1);
    for (const name of ["图片1", "图1", "image1", "image 1", "1", "角色定妆照"]) {
      expect(aliases.has(name), name).toBe(true);
    }
  });
  it("视频/音频使用对应前缀", () => {
    expect(autolinkAliases(vid1).has("视频1")).toBe(true);
    expect(autolinkAliases(vid1).has("video1")).toBe(true);
    expect(autolinkAliases(audio1).has("音频1")).toBe(true);
  });
  it("token 标签为 槽位+N", () => {
    expect(autolinkTokenLabel(img1)).toBe("图片1");
    expect(autolinkTokenLabel(vid1)).toBe("视频1");
  });
});

describe("scanAutolink", () => {
  it("匹配中英文别名", () => {
    const { hits } = scanAutolink("把图1放大，参考image2的色调", [img1, img2]);
    expect(hits.map((h) => h.matched)).toEqual(["图1", "image2"]);
  });
  it("只匹配已连接候选（未传入的不解析）", () => {
    const { hits } = scanAutolink("把图1和图3合成", [img1]);
    expect(hits.map((h) => h.matched)).toEqual(["图1"]);
  });
  it("歧义别名跳过不猜", () => {
    const dup = { ...img2, id: "n9", nodeId: "n9", title: "角色定妆照" };
    const { hits, ambiguousAliases } = scanAutolink("用角色定妆照做底", [img1, dup]);
    expect(hits).toEqual([]);
    expect(ambiguousAliases).toContain("角色定妆照");
  });
  it("同名别名多处命中各自成 hit", () => {
    const { hits } = scanAutolink("图1打光，图1再裁切", [img1]);
    expect(hits).toHaveLength(2);
  });
  it("不触碰已有 @token", () => {
    const { hits } = scanAutolink("参考@图片1 和图1", [img1]);
    expect(hits).toHaveLength(1);
    expect(hits[0].matched).toBe("图1");
    expect(hits[0].start).toBeGreaterThan(6);
  });
  it("长别名优先（image 1 先于 1）", () => {
    const { hits } = scanAutolink("按 image 1 处理", [img1]);
    expect(hits).toHaveLength(1);
    expect(hits[0].matched).toBe("image 1");
  });
  it("裸序号要求严格边界", () => {
    expect(scanAutolink("第2场收尾", [img2]).hits).toEqual([]);
    expect(scanAutolink("选 2 这张", [img2]).hits.map((h) => h.matched)).toEqual(["2"]);
    expect(scanAutolink("image12版本", [img1]).hits).toEqual([]);
  });
});

describe("findAutolinkMatchAtCursor", () => {
  it("光标紧跟别名时命中", () => {
    const text = "把图1";
    const hit = findAutolinkMatchAtCursor(text, text.length, [img1]);
    expect(hit?.matched).toBe("图1");
    expect(hit?.start).toBe(1);
  });
  it("处于 @ 输入中不触发", () => {
    const text = "参考@图1";
    expect(findAutolinkMatchAtCursor(text, text.length, [img1])).toBeNull();
  });
  it("别名后紧跟英文数字不触发", () => {
    const text = "image1x";
    expect(findAutolinkMatchAtCursor(text, text.length, [img1])).toBeNull();
  });
  it("歧义别名不命中", () => {
    const dup = { ...img2, id: "n9", nodeId: "n9", title: "角色定妆照" };
    const text = "角色定妆照";
    expect(findAutolinkMatchAtCursor(text, text.length, [img1, dup])).toBeNull();
  });
});

describe("applyAutolink 一键全文转换", () => {
  it("替换为 @槽位 token 并保留其余文本", () => {
    const result = applyAutolink("把图1的构图套到image2上", [img1, img2]);
    expect(result.text).toBe("把@图片1 的构图套到@图片2 上");
    expect(result.applied.map((a) => a.token)).toEqual(["@图片1", "@图片2"]);
  });
  it("命中后是分隔符不补空格", () => {
    const result = applyAutolink("用图1，谢谢", [img1]);
    expect(result.text).toBe("用@图片1，谢谢");
  });
  it("既有 @token 不重复转换", () => {
    const result = applyAutolink("@夜景 和图2", [img2]);
    expect(result.text).toBe("@夜景 和@图片2");
    expect(result.applied).toHaveLength(1);
  });
  it("歧义别名保留原文并报告", () => {
    const dup = { ...img2, id: "n9", nodeId: "n9", title: "角色定妆照" };
    const result = applyAutolink("参考角色定妆照", [img1, dup]);
    expect(result.text).toBe("参考角色定妆照");
    expect(result.applied).toEqual([]);
    expect(result.ambiguousAliases).toContain("角色定妆照");
  });
  it("无可转换项原样返回", () => {
    const result = applyAutolink("随便写写", [img1]);
    expect(result.text).toBe("随便写写");
    expect(result.applied).toEqual([]);
  });
});
