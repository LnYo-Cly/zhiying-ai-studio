/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import { useWorkbenchTool } from "./use-workbench-tool";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const contract = {
  promptRequired: false,
  slots: [{ key: "subject", name: "主体图", mediaTypes: ["image"], minCount: 0, maxCount: 2, required: false }],
};

function tool(id: string, promptTemplate: string, defaultSettings?: Record<string, unknown>): CreativeCatalogItem {
  return {
    id,
    kind: "workbench_tool",
    name: id,
    promptPayload: { promptTemplate, inputContract: contract, defaultSettings },
  } as unknown as CreativeCatalogItem;
}

const TOOL_A = tool("tool-a", "模板 A", { ratio: "4:3", resolution: "2k", count: 3 });
const TOOL_B = tool("tool-b", "模板 B", { ratio: "9:16", resolution: "1k", count: 2 });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = "";
});

function mount(initialPrompt: string, onApplyPreset = vi.fn(), onPromptCommit = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  function Harness() {
    const [prompt, setPrompt] = useState(initialPrompt);
    const workbench = useWorkbenchTool({
      nodeId: "node_1",
      prompt,
      references: [],
      setPrompt,
      onPromptCommit,
      onApplyPreset,
    });
    return (
      <div>
        <output data-testid="prompt">{prompt}</output>
        <output data-testid="selected">{workbench.selected?.id ?? ""}</output>
        <output data-testid="pending">{workbench.pendingSwitch?.item.id ?? ""}</output>
        <button data-testid="select-a" onClick={() => workbench.select(TOOL_A)}>A</button>
        <button data-testid="select-b" onClick={() => workbench.select(TOOL_B)}>B</button>
        <button data-testid="replace" onClick={workbench.confirmReplace}>replace</button>
        <button data-testid="append" onClick={workbench.confirmAppend}>append</button>
        <button data-testid="cancel" onClick={workbench.cancelSwitch}>cancel</button>
        <button data-testid="edit" onClick={() => setPrompt((value) => `${value} 手写补充`)}>edit</button>
      </div>
    );
  }

  act(() => { root?.render(<Harness />); });
  return { onApplyPreset, onPromptCommit };
}

function click(testId: string) {
  const button = container?.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
  expect(button, `missing ${testId}`).toBeTruthy();
  act(() => button!.click());
}

function text(testId: string) {
  return container?.querySelector(`[data-testid="${testId}"]`)?.textContent ?? "";
}

test("空提示词切工具直接替换并套用新工具预设", () => {
  const { onApplyPreset, onPromptCommit } = mount("");
  click("select-a");
  expect(text("prompt")).toBe("模板 A");
  expect(onApplyPreset).toHaveBeenLastCalledWith(TOOL_A.promptPayload!.defaultSettings);
  expect(onPromptCommit).toHaveBeenLastCalledWith("模板 A");

  click("select-b");
  expect(text("prompt")).toBe("模板 B");
  expect(onApplyPreset).toHaveBeenLastCalledWith(TOOL_B.promptPayload!.defaultSettings);
});

test("上一工具模板未被修改时切工具也直接替换", () => {
  mount("");
  click("select-a");
  click("select-b");
  expect(text("prompt")).toBe("模板 B");
  expect(text("pending")).toBe("");
  expect(text("selected")).toBe("tool-b");
});

test("用户已编辑提示词时挂起 pendingSwitch；替换分支才覆盖", () => {
  const { onApplyPreset } = mount("用户手写提示词");
  click("select-a");
  expect(text("prompt")).toBe("用户手写提示词");
  expect(text("pending")).toBe("tool-a");
  expect(text("selected")).toBe("");

  click("replace");
  expect(text("prompt")).toBe("模板 A");
  expect(text("pending")).toBe("");
  expect(text("selected")).toBe("tool-a");
  expect(onApplyPreset).toHaveBeenLastCalledWith(TOOL_A.promptPayload!.defaultSettings);
});

test("追加分支保留用户文字并前置新工具模板", () => {
  mount("用户手写提示词");
  click("select-a");
  click("append");
  expect(text("prompt")).toBe("模板 A\n\n用户手写提示词");
  expect(text("selected")).toBe("tool-a");
});

test("取消分支保持原工具与原提示词", () => {
  mount("用户手写提示词");
  click("select-a");
  click("cancel");
  expect(text("prompt")).toBe("用户手写提示词");
  expect(text("pending")).toBe("");
  expect(text("selected")).toBe("");
});

test("修改过上一工具注入的模板文字时切工具进入确认分支", () => {
  mount("");
  click("select-a");
  click("edit");
  click("select-b");
  expect(text("prompt")).toBe("模板 A 手写补充");
  expect(text("pending")).toBe("tool-b");
});
