/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { MentionInput, type NodeRef } from "./mention-input";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement;
let root: Root;

function mount(element: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(element));
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test("panel references use neutral chips without changing removal metadata", () => {
  const refs: NodeRef[] = ["image", "audio", "video", "scene"].map((kind) => ({ nodeId: `node_${kind}`, label: kind, kind }));
  const onChange = vi.fn();
  mount(<MentionInput value="keep this prompt" onChange={onChange} items={[]} refs={refs} />);

  const chips = container.querySelectorAll(".flex.flex-wrap > span");
  expect(chips).toHaveLength(4);
  for (const chip of chips) {
    expect(chip.classList).toContain("border-line");
    expect(chip.classList).toContain("bg-surface-card");
    expect(chip.classList).toContain("text-ink-muted");
    expect(chip.className).not.toMatch(/accent-|teal-/);
  }
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="移除 audio"]')!.click());
  expect(onChange).toHaveBeenCalledWith("keep this prompt", [refs[0], refs[2], refs[3]]);
});

test("scene suggestion is neutral and still inserts the original reference", () => {
  const item = { id: "node_scene", label: "scene reference", kind: "scene" };
  const onChange = vi.fn();
  mount(<MentionInput value="@" onChange={onChange} items={[item]} refs={[]} />);

  const suggestion = container.querySelector<HTMLButtonElement>("button");
  expect(suggestion).not.toBeNull();
  const icon = suggestion!.querySelector("span");
  expect(icon!.classList).toContain("bg-surface-card");
  expect(icon!.className).not.toMatch(/accent-|teal-/);
  act(() => suggestion!.click());
  expect(onChange).toHaveBeenCalledWith("", [{ nodeId: item.id, label: item.label, kind: item.kind }]);
});
