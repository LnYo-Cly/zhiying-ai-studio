/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

function renderSelect(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(node);
  });
  return container;
}

test("闭合态 SelectValue 自动展示匹配 SelectItem 的可读文案而非原始枚举值", () => {
  const el = renderSelect(
    <Select value="short-film" onValueChange={() => {}}>
      <SelectTrigger aria-label="作品类型">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="short-film">短片</SelectItem>
        <SelectItem value="animation">漫剧</SelectItem>
      </SelectContent>
    </Select>,
  );

  expect(el.querySelector('[data-slot="select-value"]')?.textContent).toBe("短片");
});

test("支持动态 UUID 与 SelectGroup 嵌套选项的标签解析", () => {
  const projects = [
    { id: "prj_05b174ed-65d1", name: "雨夜追逐" },
    { id: "prj_99999999-aaaa", name: "赛博霓虹" },
  ];
  const el = renderSelect(
    <Select value="prj_05b174ed-65d1" onValueChange={() => {}}>
      <SelectTrigger aria-label="项目">
        <SelectValue placeholder="选择项目" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {projects.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>,
  );

  expect(el.querySelector('[data-slot="select-value"]')?.textContent).toBe("雨夜追逐");
});

test("未命中选中值时保持 placeholder 展示，显式 items 优先于自动推断", () => {
  const emptyEl = renderSelect(
    <Select value={null} onValueChange={() => {}}>
      <SelectTrigger aria-label="视频资产">
        <SelectValue placeholder="选择项目内资产" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ast_1">片头（视频）</SelectItem>
      </SelectContent>
    </Select>,
  );
  expect(emptyEl.querySelector('[data-slot="select-value"]')?.textContent).toBe("选择项目内资产");

  act(() => root?.unmount());
  emptyEl.remove();

  const overrideEl = renderSelect(
    <Select value="private" items={{ private: "仅自己可见" }} onValueChange={() => {}}>
      <SelectTrigger aria-label="可见性">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="private">不公开</SelectItem>
      </SelectContent>
    </Select>,
  );
  expect(overrideEl.querySelector('[data-slot="select-value"]')?.textContent).toBe("仅自己可见");
});
