import { describe, expect, test } from "vitest";
import type { CreativeCatalogItem } from "./creative-catalog-api";
import {
  countWorkbenchMedia,
  describeWorkbenchInputGap,
  readWorkbenchToolPayload,
  type WorkbenchInputContract,
  type WorkbenchMediaCounts,
} from "./workbench-tool";

const contract: WorkbenchInputContract = {
  promptRequired: false,
  slots: [
    { key: "subject", name: "主体图", mediaTypes: ["image"], minCount: 1, maxCount: 1, required: true },
  ],
};

const counts = (image = 0, video = 0, audio = 0): WorkbenchMediaCounts => ({ image, video, audio });

describe("describeWorkbenchInputGap", () => {
  test("缺必填图片槽位：返回槽位名，补齐后放行", () => {
    expect(describeWorkbenchInputGap({ inputContract: contract }, "", counts())).toBe("还需要 1 张图片：主体图");
    expect(describeWorkbenchInputGap({ inputContract: contract }, "", counts(1))).toBeNull();
  });

  test("超过 maxCount：给出上限原因", () => {
    expect(describeWorkbenchInputGap({ inputContract: contract }, "", counts(2))).toBe("最多 1 张图片：主体图（当前 2）");
  });

  test("promptRequired 且提示词为空：给出提示词原因", () => {
    const promptContract = { ...contract, promptRequired: true };
    expect(describeWorkbenchInputGap({ inputContract: promptContract }, "  ", counts(1))).toBe("请先填写提示词");
    expect(describeWorkbenchInputGap({ inputContract: promptContract }, "加点暖色", counts(1))).toBeNull();
  });

  test("多类型槽位按媒体计数求和；非必填空槽不报缺件", () => {
    const mixed: WorkbenchInputContract = {
      promptRequired: false,
      slots: [
        { key: "any", name: "参考素材", mediaTypes: ["image", "video"], minCount: 2, maxCount: 3, required: false },
        { key: "opt", name: "可选图", mediaTypes: ["image"], minCount: 0, maxCount: 2, required: false },
      ],
    };
    expect(describeWorkbenchInputGap({ inputContract: mixed }, "", counts(1, 0))).toBe("还需要 1 个素材：参考素材");
    expect(describeWorkbenchInputGap({ inputContract: mixed }, "", counts(1, 1))).toBeNull();
  });

  test("旧 kind / 无契约不参与判定", () => {
    expect(describeWorkbenchInputGap(null, "", counts())).toBeNull();
  });
});

describe("readWorkbenchToolPayload", () => {
  test("只认 workbench_tool 且要求 promptTemplate + inputContract.slots", () => {
    const style: CreativeCatalogItem = { id: "cat_st", kind: "style_preset", name: "电影", authorId: "official", authorName: "知影官方", commercial: true, tags: [], sortRank: 1, usageCount: 0, status: "active", favorited: false };
    expect(readWorkbenchToolPayload(style)).toBeNull();
    expect(readWorkbenchToolPayload({ ...style, kind: "workbench_tool", promptPayload: { inputContract: contract } })).toBeNull();
    expect(readWorkbenchToolPayload({ ...style, kind: "workbench_tool", promptPayload: { promptTemplate: "x", inputContract: contract } }))
      .toMatchObject({ promptTemplate: "x", inputContract: contract });
  });

  test("defaultSettings 只透传合法子字段", () => {
    const style: CreativeCatalogItem = { id: "cat_wb", kind: "workbench_tool", name: "工具", authorId: "official", authorName: "知影官方", commercial: true, tags: [], sortRank: 1, usageCount: 0, status: "active", favorited: false };
    const payload = readWorkbenchToolPayload({
      ...style,
      promptPayload: {
        promptTemplate: "x",
        inputContract: contract,
        defaultSettings: { ratio: "4:3", resolution: "2k", count: 3, bogus: "ignored" },
      },
    });
    expect(payload?.defaultSettings).toEqual({ ratio: "4:3", resolution: "2k", count: 3 });
    expect(readWorkbenchToolPayload({
      ...style,
      promptPayload: {
        promptTemplate: "x",
        inputContract: contract,
        defaultSettings: { ratio: 42, resolution: "8k", count: 9 },
      },
    })?.defaultSettings).toBeUndefined();
  });
});

test("countWorkbenchMedia 按 sourceNodeKind 计数，忽略文本引用", () => {
  expect(countWorkbenchMedia([
    { sourceNodeKind: "image" },
    { sourceNodeKind: "image" },
    { sourceNodeKind: "video" },
    { sourceNodeKind: "text" },
  ])).toEqual({ image: 2, video: 1, audio: 0 });
});
