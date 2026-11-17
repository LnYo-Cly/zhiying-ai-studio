import { expect, test } from "vitest";

import { sanitizeReturnTo } from "./return-to";

test.each([
  ["//evil.com"],
  ["/a\\b"],
  ["/a\u0001b"],
  ["https://evil.com"],
  [""],
  [undefined],
])("非法 returnTo %s 回落到 /", (value) => {
  expect(sanitizeReturnTo(value)).toBe("/");
});

test("合法站内路径原样返回", () => {
  expect(sanitizeReturnTo("/canvas?projectId=prj_1&tab=assets")).toBe("/canvas?projectId=prj_1&tab=assets");
  expect(sanitizeReturnTo("/settings")).toBe("/settings");
});
