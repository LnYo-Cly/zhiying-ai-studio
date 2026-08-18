/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { ComposerTextInput } from "./composer-text-input";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

test("PromptInput kernel keeps mention insert", () => {
  const onChange = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  hosts.push({ host, root });
  act(() => {
    root.render(
      <ComposerTextInput
        value="hello @"
        placeholder="p"
        mentions={[{ id: "n1", label: "女主", kind: "图片" }]}
        onChange={onChange}
        onSubmit={vi.fn()}
      />,
    );
  });
  const textarea = host.querySelector("textarea");
  expect(textarea).not.toBeNull();
  act(() => {
    textarea!.dispatchEvent(new InputEvent("input", { bubbles: true, data: "n" }));
    textarea!.value = "hello @";
    textarea!.setSelectionRange(7, 7);
    textarea!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // open mention by typing @ path via change handler
  act(() => {
    const event = new Event("input", { bubbles: true });
    Object.defineProperty(event, "target", { value: { value: "hello @", selectionStart: 7 } });
    textarea!.dispatchEvent(event);
  });
  // force open via key
  act(() => {
    textarea!.dispatchEvent(new KeyboardEvent("keydown", { key: "@", bubbles: true }));
  });
  const option = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("@女主"));
  expect(option).not.toBeNull();
  act(() => option!.click());
  expect(onChange).toHaveBeenCalled();
  const last = onChange.mock.calls.at(-1)?.[0] as string;
  expect(last).toContain("@女主");
});
