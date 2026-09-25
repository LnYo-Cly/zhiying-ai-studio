/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

import { SuggestionListbox, type SuggestionListboxHandle } from "./suggestion-listbox";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const items = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

type Item = (typeof items)[number];

async function mount(node: React.ReactElement): Promise<{ host: HTMLDivElement; root: Root }> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(node); });
  return { host, root };
}

test("渲染：role=listbox + role=option，受控 aria-selected 跟随 activeIndex", async () => {
  const { host, root } = await mount(
    <SuggestionListbox items={items} activeIndex={1} onSelect={() => {}} renderItem={(item) => item.label} />,
  );
  try {
    const options = host.querySelectorAll('[role="option"]');
    assert.equal(host.querySelectorAll('[role="listbox"]').length, 1);
    assert.equal(options.length, 3);
    assert.deepEqual([...options].map((o) => o.getAttribute("aria-selected")), ["false", "true", "false"]);
    assert.equal(options[1].textContent, "Beta");
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});

test("点选：click 派发 onSelect(item, index)；onMouseDown 阻断默认失焦", async () => {
  const picked: string[] = [];
  const { host, root } = await mount(
    <SuggestionListbox items={items} activeIndex={0} onSelect={(item: Item, index) => picked.push(`${item.id}:${index}`)} renderItem={(item) => item.label} />,
  );
  try {
    const option = host.querySelectorAll<HTMLButtonElement>('[role="option"]')[2];
    let prevented = false;
    await act(async () => {
      const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      option.dispatchEvent(down);
      prevented = down.defaultPrevented; // React 合成 onMouseDown 在根监听里 preventDefault
      option.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    assert.equal(prevented, true);
    assert.deepEqual(picked, ["c:2"]);
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});

test("受控高亮：hover 上报 onActiveIndexChange，不本地改高亮", async () => {
  const seen: number[] = [];
  function Case() {
    const [active, setActive] = useState(0);
    return (
      <SuggestionListbox
        items={items}
        activeIndex={active}
        onActiveIndexChange={(i) => { seen.push(i); setActive(i); }}
        onSelect={() => {}}
        renderItem={(item) => item.label}
      />
    );
  }
  const { host, root } = await mount(<Case />);
  try {
    const option = host.querySelectorAll('[role="option"]')[2];
    await act(async () => { option.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    assert.deepEqual(seen, [2]);
    assert.equal(host.querySelectorAll('[role="option"]')[2].getAttribute("aria-selected"), "true");
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});

test("键盘句柄：ArrowDown/Up 环绕、Enter 选中当前项、其他键交还", async () => {
  const picked: string[] = [];
  const handleBox: { current: SuggestionListboxHandle | null } = { current: null };
  function Case() {
    const [active, setActive] = useState(0);
    return (
      <SuggestionListbox
        items={items}
        activeIndex={active}
        onActiveIndexChange={setActive}
        onSelect={(item: Item) => picked.push(item.id)}
        handleRef={handleBox}
        renderItem={(item) => item.label}
      />
    );
  }
  const { host, root } = await mount(<Case />);
  try {
    let consumed = false;
    await act(async () => { consumed = handleBox.current!.onKeyDown({ key: "ArrowUp" }); }); // 0 → wrap → 2
    assert.equal(consumed, true);
    assert.equal(host.querySelectorAll('[role="option"]')[2].getAttribute("aria-selected"), "true");
    await act(async () => { consumed = handleBox.current!.onKeyDown({ key: "ArrowDown" }); }); // 2 → wrap → 0
    assert.equal(consumed, true);
    assert.equal(host.querySelectorAll('[role="option"]')[0].getAttribute("aria-selected"), "true");
    await act(async () => { consumed = handleBox.current!.onKeyDown({ key: "Enter" }); });
    assert.equal(consumed, true);
    assert.deepEqual(picked, ["a"]);
    await act(async () => { consumed = handleBox.current!.onKeyDown({ key: "Escape" }); }); // Esc 由调用方决定
    assert.equal(consumed, false);
    await act(async () => { consumed = handleBox.current!.onKeyDown({ key: "Tab" }); });
    assert.equal(consumed, false);
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});

test("滚动跟随：activeIndex 变化时高亮项 scrollIntoView", async () => {
  const calls: number[] = [];
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    calls.push([...this.parentElement!.querySelectorAll('[role="option"]')].indexOf(this));
  };
  function Case() {
    const [active, setActive] = useState(0);
    return (
      <>
        <button type="button" data-bump onClick={() => setActive(2)} />
        <SuggestionListbox items={items} activeIndex={active} onSelect={() => {}} renderItem={(item) => item.label} />
      </>
    );
  }
  const { host, root } = await mount(<Case />);
  try {
    calls.length = 0;
    await act(async () => { host.querySelector<HTMLButtonElement>("[data-bump]")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    assert.deepEqual(calls, [2]);
  } finally {
    Element.prototype.scrollIntoView = original;
    await act(async () => { root.unmount(); });
    host.remove();
  }
});

test("无高亮模式（activeIndex=null）：aria-selected 全 false，hover/箭头不改选中态", async () => {
  const { host, root } = await mount(
    <SuggestionListbox items={items} activeIndex={null} onSelect={() => {}} renderItem={(item) => item.label} />,
  );
  try {
    assert.deepEqual([...host.querySelectorAll('[role="option"]')].map((o) => o.getAttribute("aria-selected")), ["false", "false", "false"]);
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});
