/** @vitest-environment jsdom */

// 共享 @ 引用命令面板鉴别测试（对齐影策 canvas-resource-mention 已核实行为）：
// ① 搜索框；② 按来源分组 + heading 计数；③ 厚行 = 瓦片+标题+徽章+描述+v{n}·{n} 文件；
// ④ 来源/skillId 稳定着色；⑤ 无命中空态；⑥ 宿主键盘契约（handleRef/受控 activeIndex）；
// ⑦ 画布 TipTap 宿主适配（ComposerSuggestionList：refClass→source、kind→本地化标签）。

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { ComposerCommandMenu, commandSourceColor, type ComposerCommandItem, type ComposerCommandMenuHandle } from "./composer-command-menu";
import { ComposerSuggestionList, type SuggestionItem, type SuggestionListRef } from "./composer-suggestion-list";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 未实现 scrollIntoView；cmdk 选中项变化时会调用以滚入视野。
Element.prototype.scrollIntoView = () => {};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = "";
});

function mount(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => { root?.render(node); });
  return container;
}

async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 30)); });
}

const menu = () => document.querySelector<HTMLElement>("[data-composer-command-menu]");
const headings = () => [...document.querySelectorAll<HTMLElement>("[cmdk-group-heading]")];
const option = (id: string) => document.querySelector<HTMLElement>(`[data-command-item="${id}"]`);

const ITEMS: ComposerCommandItem[] = [
  { id: "n1", label: "分镜一", kind: "shot", kindLabel: "分镜", source: "node", description: "开场雨夜巷口" },
  { id: "n2", label: "角色林澈", kind: "character", kindLabel: "角色", source: "node" },
  { id: "a1", label: "海报底图", kind: "image", kindLabel: "图片", source: "asset", version: 3, fileCount: 12 },
  { id: "sk1", label: "拉片分镜", kind: "技能", source: "skill", description: "分析影片结构", meta: "分析" },
];

function mountMenu(props?: Partial<Parameters<typeof ComposerCommandMenu>[0]>) {
  const ref: { current: ComposerCommandMenuHandle | null } = { current: null };
  mount(
    <ComposerCommandMenu
      open
      items={ITEMS}
      query=""
      onQueryChange={() => {}}
      onSelect={() => {}}
      handleRef={ref}
      {...props}
    />,
  );
  return ref;
}

test("无查询词按来源分组，heading 带计数；行内描述与 v{n}·{n} 文件徽章", async () => {
  mountMenu();
  await settle();
  const map = headings().map((el) => el.textContent ?? "");
  expect(map.join("|")).toContain("画布节点");
  expect(map.join("|")).toContain("素材库");
  expect(map.join("|")).toContain("技能库");
  // 计数由面板按 source 现算：node 2 / asset 1 / skill 1
  expect(headings().find((el) => el.textContent?.startsWith("画布节点"))?.textContent).toContain("2");
  expect(option("a1")?.textContent).toContain("v3 · 12 文件");
  expect(option("n1")?.textContent).toContain("开场雨夜巷口");
  expect(option("sk1")?.textContent).toContain("技能");
});

test("有查询词跨来源平铺过滤", async () => {
  mountMenu({ query: "拉片" });
  await settle();
  expect(headings().length).toBe(0);
  expect(document.querySelectorAll("[data-command-item]").length).toBe(1);
  expect(option("sk1")).toBeTruthy();
});

test("零命中渲染空态而非残留分组", async () => {
  mountMenu({ query: "zzzz" });
  await settle();
  expect(headings().length).toBe(0);
  expect(document.querySelectorAll("[data-command-item]").length).toBe(0);
  expect(menu()?.textContent).toContain("暂无匹配项");
});

test("来源色：同色源同色、不同源分色、skillId 哈希稳定；搜索框只做本地过滤", async () => {
  const onQueryChange = vi.fn();
  mountMenu({ onQueryChange });
  await settle();
  expect(option("n1")?.getAttribute("data-accent-color")).toBe(commandSourceColor("node"));
  expect(option("n2")?.getAttribute("data-accent-color")).toBe(commandSourceColor("node"));
  expect(option("a1")?.getAttribute("data-accent-color")).toBe(commandSourceColor("asset"));
  expect(option("sk1")?.getAttribute("data-accent-color")).toBe(commandSourceColor("sk1"));
  const input = menu()?.querySelector<HTMLInputElement>("input");
  expect(input?.getAttribute("placeholder")).toBe("搜索节点、素材或技能");
  const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setNativeValue.call(input, "林");
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
  // 过滤只在面板内生效：命中项留下、其余移除；宿主只收到过滤词通知。
  expect(document.querySelectorAll("[data-command-item]").length).toBe(1);
  expect(option("n2")).toBeTruthy();
  expect(onQueryChange).toHaveBeenLastCalledWith("林");
});

test("handleRef 键盘契约：↓ 环绕移动、Enter 选中当前项、其他键交还宿主", async () => {
  const picked: string[] = [];
  const ref = mountMenu({ onSelect: (item) => picked.push(item.id) });
  await settle();
  act(() => { expect(ref.current?.onKeyDown({ key: "ArrowDown" })).toBe(true); });
  await settle();
  expect(option("n2")?.getAttribute("data-selected")).not.toBeNull();
  expect(ref.current?.onKeyDown({ key: "Enter" })).toBe(true);
  expect(picked).toEqual(["n2"]);
  expect(ref.current?.onKeyDown({ key: "x" })).toBe(false);
});

test("受控 activeIndex：宿主持有高亮位，optionIdPrefix 生成可预测行 id", async () => {
  mount(
    <ComposerCommandMenu
      open
      items={ITEMS}
      query=""
      onQueryChange={() => {}}
      onSelect={() => {}}
      activeIndex={1}
      optionIdPrefix="mention-option"
    />,
  );
  await settle();
  expect(document.getElementById("mention-option-1")).toBeTruthy();
  expect(option("n2")?.getAttribute("data-selected")).not.toBeNull();
});

test("画布宿主：refClass→source 分组、kind→本地化徽章、Enter 命令回调拿到原 item", async () => {
  const canvasItems: SuggestionItem[] = [
    { id: "node_1", label: "图片节点1", kind: "image", nodeId: "node_1", refClass: "node", previewUrl: "https://x/y.png" },
    { id: "asset_1", label: "海报底图", kind: "image", assetId: "asset_1", refClass: "asset" },
    { id: "param_1", label: "16:9", kind: "参数", refClass: "param" },
  ];
  const ref: { current: SuggestionListRef | null } = { current: null };
  const picked: SuggestionItem[] = [];
  mount(
    <ComposerSuggestionList
      ref={ref}
      items={canvasItems}
      command={(item) => picked.push(item)}
      rect={new DOMRect(0, 0, 10, 10)}
      query=""
    />,
  );
  await settle();
  expect(menu()).toBeTruthy();
  const texts = headings().map((el) => el.textContent ?? "").join("|");
  expect(texts).toContain("画布节点");
  expect(texts).toContain("素材库");
  expect(texts).toContain("参数预设");
  // kind=image 命中 nodeKindMeta → 徽章本地化为「图片」
  expect(option("node_1")?.textContent).toContain("图片");
  // Enter 选中第一项 → command 回调收到原始 ComposerMentionItem（含 nodeId/refClass）
  act(() => { expect(ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key: "Enter" }) })).toBe(true); });
  expect(picked[0]).toMatchObject({ id: "node_1", nodeId: "node_1", refClass: "node" });
});

const PARAM_ITEMS: SuggestionItem[] = [
  { id: "node_1", label: "图片节点1", kind: "image", nodeId: "node_1", refClass: "node" },
  { id: "param:summary", label: "画幅 4:3 · 清晰度 1K · 张数 1", kind: "参数", refClass: "param", paramSummary: true },
  { id: "param:ratio:16:9", label: "画幅·16:9", kind: "参数", refClass: "param", param: { key: "ratio", value: "16:9" } },
  { id: "param:resolution:2k", label: "清晰度·2K", kind: "参数", refClass: "param", param: { key: "resolution", value: "2k" } },
];

function mountParamList(command: (item: SuggestionItem) => void) {
  mount(
    <ComposerSuggestionList
      items={PARAM_ITEMS}
      command={command}
      rect={new DOMRect(0, 0, 10, 10)}
      query=""
    />,
  );
}

test("参数候选默认折叠为当前值摘要；展开后选中仍回调原 param item", async () => {
  const picked: SuggestionItem[] = [];
  mountParamList((item) => picked.push(item));
  await settle();
  // 默认折叠：参数组只出摘要行，枚举不占列表
  expect(option("param:summary")?.textContent).toContain("画幅 4:3 · 清晰度 1K · 张数 1");
  expect(option("param:ratio:16:9")).toBeNull();
  // 点摘要展开可选项
  act(() => { option("param:summary")!.click(); });
  await settle();
  expect(option("param:ratio:16:9")).toBeTruthy();
  // 选中参数 → 原 param item 交给 command（既有 commit 链路）
  act(() => { option("param:ratio:16:9")!.click(); });
  await settle();
  expect(picked).toHaveLength(1);
  expect(picked[0]).toMatchObject({ id: "param:ratio:16:9", refClass: "param", param: { key: "ratio", value: "16:9" } });
});

test("参数折叠：面板搜索参数值时直接出枚举，不必先展开", async () => {
  mountParamList(() => {});
  await settle();
  const input = menu()?.querySelector<HTMLInputElement>("input");
  const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setNativeValue.call(input, "2K");
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
  expect(option("param:resolution:2k")).toBeTruthy();
  expect(option("param:summary")).toBeNull();
});
