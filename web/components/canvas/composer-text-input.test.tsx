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

test("plain textarea keeps mention insert without InputGroup shell", () => {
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
  expect(host.querySelector("[data-slot='input-group']")).toBeNull();
  act(() => {
    textarea!.dispatchEvent(new KeyboardEvent("keydown", { key: "@", bubbles: true }));
  });
  const option = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("@女主"));
  expect(option).not.toBeNull();
  act(() => option!.click());
  expect(onChange).toHaveBeenCalled();
  const last = onChange.mock.calls.at(-1)?.[0] as string;
  expect(last).toContain("@女主");
  expect(last).not.toContain("@@");
});
