/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));
import { api } from "@/lib/auth/auth-client";
import { CreativeCatalogModal } from "./creative-catalog-modal";
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";

const apiMock = vi.mocked(api);

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SQUARE_ITEM: CreativeCatalogItem = {
  id: "cat_official", kind: "style_preset", name: "官方风", previewUri: null,
  authorId: "official", authorName: "知影官方", commercial: false, tags: [],
  sortRank: 1, usageCount: 9, status: "active", favorited: false,
};
const MINE_ITEM: CreativeCatalogItem = {
  ...SQUARE_ITEM, id: "cat_mine", name: "我的风", authorId: "usr_1", authorName: "usr_1", usageCount: 0,
};
const WORKBENCH_ITEM: CreativeCatalogItem = {
  ...SQUARE_ITEM, id: "cat_wb", kind: "workbench_tool", name: "一键净底",
  promptPayload: { promptTemplate: "remove background", inputContract: { promptRequired: false, slots: [] } },
};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  document.body.innerHTML = "";
  apiMock.mockReset();
});

function mockApi() {
  apiMock.mockImplementation(async (url: string, init?: { method?: string; body?: unknown }) => {
    if (url.startsWith("/api/v1/catalog/items/mine")) {
      return { items: [MINE_ITEM], page: 1, pageSize: 48, total: 1 };
    }
    if (url === "/api/v1/catalog/items" && init?.method === "POST") {
      const body = init.body as Record<string, unknown>;
      return { ...MINE_ITEM, id: "cat_new", name: body.name };
    }
    if (url.startsWith("/api/v1/catalog/items?")) {
      const items = url.includes("kind=workbench_tool") ? [WORKBENCH_ITEM] : [SQUARE_ITEM];
      return { items, page: 1, pageSize: 48, total: items.length };
    }
    if (init?.method === "DELETE") return undefined;
    return [];
  });
}

async function mountModal(kind: CreativeCatalogKind = "style_preset") {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  mockApi();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<CreativeCatalogModal open kind={kind} onClose={onClose} onSelect={onSelect} />);
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  return { onSelect, onClose };
}

const tabButton = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement;

const setValue = (el: HTMLElement, value: string, proto: object) => {
  (Object.getOwnPropertyDescriptor(proto, "value")!.set as (this: HTMLElement, v: string) => void).call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};

test("风格广场：广场/收藏/最近/我的风格四页签", async () => {
  await mountModal();
  // data 属性必须落在 DialogContent 上才会进 DOM（挂 Dialog 根会静默丢失）
  expect(document.querySelector("[data-creative-catalog-modal]")).not.toBeNull();
  for (const label of ["风格广场", "我的收藏", "最近使用", "我的风格"]) {
    assert.ok(tabButton(label), `缺页签 ${label}`);
  }
  expect(document.body.textContent ?? "").toContain("官方风");
});

test("工具广场：按 workbench_tool 打开，页签与卡片可选", async () => {
  const { onSelect } = await mountModal("workbench_tool");
  assert.ok(tabButton("工具广场"), "缺工具广场页签");
  expect(tabButton("我的风格")).toBeUndefined();
  const card = [...document.querySelectorAll("article button")].find((button) => (button.textContent ?? "").includes("一键净底")) as HTMLButtonElement;
  assert.ok(card, "缺工具卡片");
  await act(async () => { card.click(); });
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ kind: "workbench_tool", id: "cat_wb" }));
});

test("我的风格页签拉取 mine 列表", async () => {
  await mountModal();
  await act(async () => { tabButton("我的风格").click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(document.body.textContent ?? "").toContain("我的风");
  assert.ok(apiMock.mock.calls.some(([url]) => String(url).includes("/mine")), "应调 mine 接口");
});

test("新建风格：填表保存后切到我的风格", async () => {
  await mountModal();
  await act(async () => {
    (document.querySelector("[data-catalog-new-style]") as HTMLButtonElement).click();
  });
  expect(document.querySelector("[data-style-editor-modal]")).not.toBeNull();
  const nameInput = document.querySelector('[aria-label="风格名称"]') as HTMLInputElement;
  const promptInput = document.querySelector('[aria-label="视觉提示词"]') as HTMLTextAreaElement;
  const saveBtn = document.querySelector("[data-style-editor-save]") as HTMLButtonElement;
  assert.ok(nameInput && promptInput && saveBtn, "编辑器表单缺项");
  expect(saveBtn.disabled).toBe(true);
  await act(async () => {
    setValue(nameInput, "东方志怪", HTMLInputElement.prototype);
    setValue(promptInput, "工笔暗彩", HTMLTextAreaElement.prototype);
  });
  expect(saveBtn.disabled).toBe(false);
  await act(async () => { saveBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  const post = apiMock.mock.calls.find(([url, init]) => url === "/api/v1/catalog/items" && (init as { method?: string })?.method === "POST");
  assert.ok(post, "应 POST 创建风格");
  expect((post![1] as { body: Record<string, unknown> }).body).toMatchObject({ kind: "style_preset", name: "东方志怪" });
});

test("已在「我的风格」页签内新建：新卡立即出现", async () => {
  await mountModal();
  await act(async () => { tabButton("我的风格").click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  await act(async () => {
    (document.querySelector("[data-catalog-new-style]") as HTMLButtonElement).click();
  });
  const nameInput = document.querySelector('[aria-label="风格名称"]') as HTMLInputElement;
  const promptInput = document.querySelector('[aria-label="视觉提示词"]') as HTMLTextAreaElement;
  await act(async () => {
    setValue(nameInput, "东方志怪", HTMLInputElement.prototype);
    setValue(promptInput, "工笔暗彩", HTMLTextAreaElement.prototype);
  });
  await act(async () => { (document.querySelector("[data-style-editor-save]") as HTMLButtonElement).click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  // setTab("mine") 在已是 mine 时是 no-op，不会触发 load；新卡必须本地插入
  const cards = [...document.querySelectorAll("article")].map((card) => card.textContent ?? "");
  expect(cards.some((text) => text.includes("东方志怪"))).toBe(true);
});

test("我的风格卡可删除（确认后调 DELETE 并移除）", async () => {
  await mountModal();
  await act(async () => { tabButton("我的风格").click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  const realConfirm = window.confirm;
  window.confirm = (() => true) as typeof window.confirm;
  try {
    const delBtn = document.querySelector('[aria-label="删除风格我的风"]') as HTMLButtonElement;
    assert.ok(delBtn, "缺删除钮");
    await act(async () => { delBtn.click(); });
    assert.ok(apiMock.mock.calls.some(([url, init]) =>
      String(url).includes("/api/v1/catalog/items/cat_mine") && (init as { method?: string })?.method === "DELETE"), "应调 DELETE");
    // 页签名「我的风格」必然在 DOM 中，改判卡片本身被移除
    const cards = [...document.querySelectorAll("article")];
    expect(cards.some((card) => (card.textContent ?? "").includes("我的风"))).toBe(false);
    expect(document.querySelector('[aria-label="删除风格我的风"]')).toBeNull();
  } finally {
    window.confirm = realConfirm;
  }
});
