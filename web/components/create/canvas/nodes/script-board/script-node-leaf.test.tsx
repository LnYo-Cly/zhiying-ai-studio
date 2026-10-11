/** @vitest-environment jsdom */

/**
 * script 卡上编辑器 v1：空态（提示词 + AI 生成分镜）/ 内容态（场分组 + 镜行
 * 行内改 + 增删镜 +「N 镜 · Xs」头）/「完整编辑」键派详情事件。
 * 写回断言派发的 SCRIPT_BOARD_EVENT detail（整块 V2 content）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { SCRIPT_BOARD_EVENT, type ScriptBoardDetail } from "@/lib/zhiying/script-storyboard";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { SCRIPT_DETAIL_OPEN_EVENT } from "@/components/create/hooks/canvas-script-detail";
import { ScriptNodeLeaf } from "./script-node-leaf";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

function shot(id: string, number: number, visual: string, durationSeconds = 5): StoryboardShot {
  return {
    id, number, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
    visual, dialogue: "", sfx: "", durationSeconds, characterRefs: [],
  };
}

function makeScriptNode(content: ScriptNodeContentV2): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "script", { x: 0, y: 0 }).workflow;
  const node = workflow.nodes.at(-1)!;
  return { ...node, content: content as WorkflowNode["content"] };
}

function setTextareaValue(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

function collectBoardEvents(fn: () => void): ScriptBoardDetail[] {
  const details: ScriptBoardDetail[] = [];
  const onEvent = (event: Event) => details.push((event as CustomEvent<ScriptBoardDetail>).detail);
  window.addEventListener(SCRIPT_BOARD_EVENT, onEvent);
  try {
    fn();
  } finally {
    window.removeEventListener(SCRIPT_BOARD_EVENT, onEvent);
  }
  return details;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const noop = () => {};

test("空态：提示词输入 + AI 生成分镜键 + 0 镜头", () => {
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-script-board]"), "应渲染卡上编辑器");
  assert.ok(host.querySelector('textarea[aria-label="分镜生成提示词"]'), "应有提示词输入");
  assert.ok([...host.querySelectorAll("button")].some((b) => b.textContent?.includes("AI 生成分镜")), "应有生成键");
  assert.match(host.textContent ?? "", /0 镜 · 0s/);
});

test("内容态：场分组 + 镜行 + N 镜 · Xs 头 + 首帧计数", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{
          id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
          shots: [shot("sh_1", 1, "少女眺望灯火", 5), { ...shot("sh_2", 2, "城市全景", 8), firstFrameNodeId: "node_img" }],
        }],
      })}
      onTryAction={noop}
    />,
  );
  assert.match(host.textContent ?? "", /2 镜 · 13s/);
  assert.match(host.textContent ?? "", /首帧 1\/2/);
  assert.ok(host.textContent?.includes("INT. 天台 - 夜"), "应显示场标题");
  assert.equal(host.querySelectorAll("[data-script-shot-row]").length, 2);
  assert.ok(host.querySelector('[aria-label="第 1 镜画面描述"]'), "镜行应有画面输入");
});

test("行内改画面：失焦后派发整块 content", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "旧画面")] }],
      })}
      onTryAction={noop}
    />,
  );
  const area = host.querySelector<HTMLTextAreaElement>('[aria-label="第 1 镜画面描述"]')!;
  const details = collectBoardEvents(() => {
    act(() => { area.focus(); });
    act(() => { setTextareaValue(area, "新画面"); });
    act(() => { area.blur(); });
  });
  assert.equal(details.length, 1);
  assert.equal(details[0].content.scenes[0].shots[0].visual, "新画面");
});

test("删镜：派发移除后 content 且镜号连续", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{
          id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
          shots: [shot("sh_1", 1, "一"), shot("sh_2", 2, "二"), shot("sh_3", 3, "三")],
        }],
      })}
      onTryAction={noop}
    />,
  );
  const details = collectBoardEvents(() => {
    act(() => { (host.querySelector('[aria-label="删除第 1 镜"]') as HTMLButtonElement).click(); });
  });
  assert.equal(details.length, 1);
  const shots = details[0].content.scenes[0].shots;
  assert.deepEqual(shots.map((s) => s.visual), ["二", "三"]);
  assert.deepEqual(shots.map((s) => s.number), [1, 2]);
});

test("加一镜：末尾追加 5 秒空镜", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }],
      })}
      onTryAction={noop}
    />,
  );
  const details = collectBoardEvents(() => {
    act(() => { (host.querySelector('[aria-label="在场加一镜"]') as HTMLButtonElement).click(); });
  });
  assert.equal(details.length, 1);
  const shots = details[0].content.scenes[0].shots;
  assert.equal(shots.length, 2);
  assert.equal(shots[1].visual, "");
  assert.equal(shots[1].durationSeconds, 5);
  assert.equal(shots[1].number, 2);
});

test("完整编辑键：派详情打开事件", () => {
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  let opened: string | null = null;
  const onOpen = (event: Event) => { opened = (event as CustomEvent<{ nodeId: string }>).detail.nodeId; };
  window.addEventListener(SCRIPT_DETAIL_OPEN_EVENT, onOpen);
  try {
    act(() => {
      [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("完整编辑"))!.click();
    });
  } finally {
    window.removeEventListener(SCRIPT_DETAIL_OPEN_EVENT, onOpen);
  }
  assert.ok(opened, "应派发详情打开事件");
});

test("行内改台词/音效：失焦后派发", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }],
      })}
      onTryAction={noop}
    />,
  );
  const dialogue = host.querySelector<HTMLInputElement>('[aria-label="第 1 镜台词"]')!;
  const sfx = host.querySelector<HTMLInputElement>('[aria-label="第 1 镜音效"]')!;
  assert.ok(dialogue && sfx, "镜行应有台词/音效输入");
  const details = collectBoardEvents(() => {
    act(() => { dialogue.focus(); setInputValue(dialogue, "天亮了"); dialogue.blur(); });
    act(() => { sfx.focus(); setInputValue(sfx, "风声"); sfx.blur(); });
  });
  assert.equal(details.length, 2);
  assert.equal(details[0].content.scenes[0].shots[0].dialogue, "天亮了");
  assert.equal(details[1].content.scenes[0].shots[0].sfx, "风声");
});

test("景别运镜选择器：点选后派发（与抽屉同一件）", async () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }],
      })}
      onTryAction={noop}
    />,
  );
  const trigger = host.querySelector<HTMLButtonElement>('[aria-label="景别运镜"]')!;
  assert.ok(trigger, "镜行应挂载景别运镜选择器");
  const details: ScriptBoardDetail[] = [];
  const onEvent = (event: Event) => details.push((event as CustomEvent<ScriptBoardDetail>).detail);
  window.addEventListener(SCRIPT_BOARD_EVENT, onEvent);
  try {
    await act(async () => { trigger.click(); });
    const cell = [...document.querySelectorAll("button")].find((b) => b.textContent === "特写") as HTMLButtonElement;
    assert.ok(cell, "应弹出景别选项");
    await act(async () => { cell.click(); });
  } finally {
    window.removeEventListener(SCRIPT_BOARD_EVENT, onEvent);
  }
  assert.equal(details.length, 1);
  assert.equal(details[0].content.scenes[0].shots[0].shotSize, "CU");
});
