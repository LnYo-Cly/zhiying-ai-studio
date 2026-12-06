/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createDefaultWorldbook, type WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { WorldbookEditor, WorldbookSidebar } from "./worldbook-panel";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("WorldbookEditor & WorldbookSidebar", () => {
  test("adds and removes project-level hardRules via inline controls", () => {
    const doc: WorldbookDocument = createDefaultWorldbook("proj_1");
    const onDocumentChange = vi.fn();

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <WorldbookEditor
        document={doc}
        entry={doc.entries[0]}
        onDocumentChange={onDocumentChange}
        onEntryChange={vi.fn()}
        onDelete={vi.fn()}
        onCreate={vi.fn()}
      />,
    ));

    const ruleInput = host.querySelector<HTMLInputElement>('input[aria-label="新增项目硬规则"]');
    expect(ruleInput).not.toBeNull();
    act(() => setNativeValue(ruleInput!, "主角左颊泪痣不可消失"));
    act(() => {
      ruleInput!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onDocumentChange).toHaveBeenCalledWith({
      hardRules: [...doc.hardRules, "主角左颊泪痣不可消失"],
    });

    const removeBtn = host.querySelector<HTMLButtonElement>(`button[aria-label="移除硬规则：${doc.hardRules[0]}"]`);
    expect(removeBtn).not.toBeNull();
    act(() => removeBtn!.click());
    expect(onDocumentChange).toHaveBeenCalledWith({ hardRules: [] });
  });

  test("adds and removes entry tags and toggles hard flag", () => {
    const doc: WorldbookDocument = createDefaultWorldbook("proj_1");
    const entry = doc.entries[0];
    const onEntryChange = vi.fn();

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <WorldbookEditor
        document={doc}
        entry={entry}
        onDocumentChange={vi.fn()}
        onEntryChange={onEntryChange}
        onDelete={vi.fn()}
        onCreate={vi.fn()}
      />,
    ));

    const tagInput = host.querySelector<HTMLInputElement>('input[aria-label="新增条目标签"]');
    act(() => setNativeValue(tagInput!, "短夹克"));
    act(() => {
      tagInput!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onEntryChange).toHaveBeenCalledWith(expect.objectContaining({
      tags: [...entry.tags, "短夹克"],
    }));

    const removeTagBtn = host.querySelector<HTMLButtonElement>(`button[aria-label="移除标签：${entry.tags[0]}"]`);
    act(() => removeTagBtn!.click());
    expect(onEntryChange).toHaveBeenCalledWith(expect.objectContaining({
      tags: entry.tags.slice(1),
    }));

    const hardCheckbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(hardCheckbox?.className).toContain("accent-accent-danger");
    expect(hardCheckbox?.className).not.toContain("accent-rose-400");
  });

  test("WorldbookSidebar filters entries and selects entry", () => {
    const doc = createDefaultWorldbook("proj_1");
    const onSelect = vi.fn();

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <WorldbookSidebar
        document={doc}
        selectedId="world_scene_rooftop"
        query="天台"
        kind="all"
        onSelect={onSelect}
        onQueryChange={vi.fn()}
        onKindChange={vi.fn()}
        onCreate={vi.fn()}
      />,
    ));

    expect(host.textContent).toContain("雨夜天台");
    expect(host.textContent).not.toContain("林澈");
    const allFilter = [...host.querySelectorAll("button")].find((btn) => btn.textContent === "全部");
    expect(allFilter?.getAttribute("aria-pressed")).toBe("true");
    const entryButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("雨夜天台"));
    expect(entryButton?.getAttribute("aria-current")).toBe("true");
    act(() => entryButton?.click());
    expect(onSelect).toHaveBeenCalledWith("world_scene_rooftop");
  });
});
