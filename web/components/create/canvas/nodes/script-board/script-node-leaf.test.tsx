/** @vitest-environment jsdom */

/**
 * script 卡上编辑器 v1：空态（提示词 + AI 生成分镜）/ 内容态（场分组 + 镜行
 * 行内改 + 增删镜 +「N 镜 · Xs」头）/「完整编辑」键派详情事件。
 * 写回断言派发的 SCRIPT_BOARD_EVENT detail（整块 V2 content）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { SCRIPT_BOARD_EVENT, type ScriptBoardDetail } from "@/lib/zhiying/script-storyboard";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { SCRIPT_DETAIL_OPEN_EVENT } from "@/components/create/hooks/canvas-script-detail";
import { ScriptNodeLeaf } from "./script-node-leaf";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));
import { api } from "@/lib/auth/auth-client";
const apiMock = vi.mocked(api);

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
  apiMock.mockReset();
});

function rawScene(heading: string, visuals: string[]) {
  return {
    id: `raw_${heading}`, heading, synopsis: "", body: "", characterRefs: [],
    shots: visuals.map((visual, i) => ({
      id: `raw_sh_${i}`, number: i + 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
      visual, dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [], cast: [],
    })),
  };
}

async function runGenerate(host: HTMLDivElement, prompt: string) {
  const box = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="分镜生成提示词"]')!;
  act(() => { box.focus(); setTextareaValue(box, prompt); });
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("AI 生成分镜"))!.click();
  });
}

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

test("批量生视频键：有首帧计数 + 派 video 批量事件", () => {
  const shots = [shot("sh_1", 1, "一"), { ...shot("sh_2", 2, "二"), firstFrameNodeId: "node_img" }];
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({ kind: "script", scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots }] })}
      onTryAction={noop}
    />,
  );
  const btn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("批量生视频"))!;
  assert.ok(btn, "应渲染批量生视频键");
  assert.ok(btn.textContent?.includes("(1)"), `计数应为(1)，实际 ${btn.textContent}`);
  let detail: { kind: string } | null = null;
  const onBatch = (event: Event) => { detail = (event as CustomEvent).detail; };
  window.addEventListener("zhiying:script-batch-generate", onBatch);
  try {
    act(() => { btn.click(); });
  } finally {
    window.removeEventListener("zhiying:script-batch-generate", onBatch);
  }
  assert.equal(detail!.kind, "video");
});

test("动作拆分键：派动作板事件", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({ kind: "script", scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }] })}
      onTryAction={noop}
    />,
  );
  const btn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("动作拆分"))!;
  assert.ok(btn, "应渲染动作拆分键");
  let fired = false;
  const onBoards = () => { fired = true; };
  window.addEventListener("zhiying:script-action-boards", onBoards);
  try {
    act(() => { btn.click(); });
  } finally {
    window.removeEventListener("zhiying:script-action-boards", onBoards);
  }
  assert.equal(fired, true);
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

test("AI 生成：结果先进预审浮层，不直接落表", async () => {
  apiMock.mockResolvedValue({ scenes: [rawScene("INT. 天台 - 夜", ["少女眺望灯火", "城市全景"])] });
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  const details: ScriptBoardDetail[] = [];
  const onEvent = (event: Event) => details.push((event as CustomEvent<ScriptBoardDetail>).detail);
  window.addEventListener(SCRIPT_BOARD_EVENT, onEvent);
  try {
    await runGenerate(host, "天台夜戏");
  } finally {
    window.removeEventListener(SCRIPT_BOARD_EVENT, onEvent);
  }
  assert.equal(details.length, 0, "预审前不应派发写回");
  assert.ok(host.querySelector("[data-script-review]"), "应出现预审浮层");
  assert.ok(host.textContent?.includes("INT. 天台 - 夜"), "预审应列出场");
  assert.ok(host.textContent?.includes("1 场 · 2 镜"), "预审应显示场镜计数");
  assert.ok([...host.querySelectorAll("button")].some((b) => b.textContent === "确认生成分镜"), "卡上确认键文案");
});

test("预审确认：落表并清空", async () => {
  apiMock.mockResolvedValue({ scenes: [rawScene("INT. 天台 - 夜", ["少女眺望灯火"])] });
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  await runGenerate(host, "天台夜戏");
  const details: ScriptBoardDetail[] = [];
  const onEvent = (event: Event) => details.push((event as CustomEvent<ScriptBoardDetail>).detail);
  window.addEventListener(SCRIPT_BOARD_EVENT, onEvent);
  try {
    await act(async () => {
      [...host.querySelectorAll("button")].find((b) => b.textContent === "确认生成分镜")!.click();
    });
  } finally {
    window.removeEventListener(SCRIPT_BOARD_EVENT, onEvent);
  }
  assert.equal(details.length, 1);
  assert.equal(details[0].content.scenes.length, 1);
  assert.equal(details[0].content.scenes[0].shots[0].visual, "少女眺望灯火");
  assert.equal(host.querySelector("[data-script-review]"), null);
});

test("预审取消：回生成盒，不派发", async () => {
  apiMock.mockResolvedValue({ scenes: [rawScene("INT. 天台 - 夜", ["少女眺望灯火"])] });
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  await runGenerate(host, "天台夜戏");
  const details = collectBoardEvents(() => {
    act(() => {
      [...host.querySelectorAll("button")].find((b) => b.textContent === "取消")!.click();
    });
  });
  assert.equal(details.length, 0);
  assert.equal(host.querySelector("[data-script-review]"), null);
  assert.ok(host.querySelector('textarea[aria-label="分镜生成提示词"]'), "应回到生成盒");
});

test("预审移除场：场数减少", async () => {
  apiMock.mockResolvedValue({ scenes: [rawScene("场一", ["一"]), rawScene("场二", ["二"])] });
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  await runGenerate(host, "两场戏");
  assert.ok(host.textContent?.includes("2 场 · 2 镜"));
  act(() => {
    (host.querySelector('[aria-label="移除此场"]') as HTMLButtonElement).click();
  });
  assert.ok(host.textContent?.includes("1 场 · 1 镜"));
});

test("机位/焦距下拉显示中文标签而非原值", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [{ ...shot("sh_1", 1, "一"), cameraAngle: "low", focalLength: 85 }] }],
      })}
      onTryAction={noop}
    />,
  );
  // Base UI Select.Value 默认渲染原值（items 未挂载时查不到 label），必须显式映射。
  assert.ok(host.querySelector('[aria-label="第 1 镜机位"]')?.textContent?.includes("仰拍"), "机位应显示中文");
  assert.ok(host.querySelector('[aria-label="第 1 镜焦距"]')?.textContent?.includes("85mm"), "焦距应显示 mm");
});

test("行内改光线/表演：失焦后派发", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }],
      })}
      onTryAction={noop}
    />,
  );
  const lighting = host.querySelector<HTMLInputElement>('[aria-label="第 1 镜光线"]')!;
  const performance = host.querySelector<HTMLInputElement>('[aria-label="第 1 镜表演"]')!;
  assert.ok(lighting && performance, "镜行应有光线/表演输入");
  const details = collectBoardEvents(() => {
    act(() => { lighting.focus(); setInputValue(lighting, "侧逆光"); lighting.blur(); });
    act(() => { performance.focus(); setInputValue(performance, "压抑克制"); performance.blur(); });
  });
  assert.equal(details.length, 2);
  assert.equal(details[0].content.scenes[0].shots[0].lighting, "侧逆光");
  assert.equal(details[1].content.scenes[0].shots[0].performance, "压抑克制");
});

test("机位/焦距下拉：点选后派发", async () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{ id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [], shots: [shot("sh_1", 1, "一")] }],
      })}
      onTryAction={noop}
    />,
  );
  const details: ScriptBoardDetail[] = [];
  const onEvent = (event: Event) => details.push((event as CustomEvent<ScriptBoardDetail>).detail);
  window.addEventListener(SCRIPT_BOARD_EVENT, onEvent);
  try {
    await act(async () => {
      (host.querySelector('[aria-label="第 1 镜机位"]') as HTMLElement).click();
    });
    const angle = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === "仰拍") as HTMLElement;
    assert.ok(angle, "应弹出机位选项");
    await act(async () => { angle.click(); });
    await act(async () => {
      (host.querySelector('[aria-label="第 1 镜焦距"]') as HTMLElement).click();
    });
    const focal = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === "85mm") as HTMLElement;
    assert.ok(focal, "应弹出焦距选项");
    await act(async () => { focal.click(); });
  } finally {
    window.removeEventListener(SCRIPT_BOARD_EVENT, onEvent);
  }
  assert.equal(details.length, 2);
  assert.equal(details[0].content.scenes[0].shots[0].cameraAngle, "low");
  assert.equal(details[1].content.scenes[0].shots[0].focalLength, 85);
});

test("批量生图键：显示待生成数，点击派发批量事件", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{
          id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
          shots: [shot("sh_1", 1, "一"), { ...shot("sh_2", 2, "二"), firstFrameNodeId: "node_img" }],
        }],
      })}
      onTryAction={noop}
    />,
  );
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("批量生图")) as HTMLButtonElement;
  assert.ok(button, "应有批量生图键");
  assert.ok(button.textContent?.includes("(1)"), "应显示待生成数");
  const seen: { nodeId?: string; kind?: string } = {};
  const onBatch = (event: Event) => Object.assign(seen, (event as CustomEvent).detail);
  window.addEventListener("zhiying:script-batch-generate", onBatch);
  try {
    act(() => { button.click(); });
  } finally {
    window.removeEventListener("zhiying:script-batch-generate", onBatch);
  }
  assert.equal(seen.kind, "image");
  assert.ok(seen.nodeId, "应携带节点 id");
});

test("空态不渲染批量生图键", () => {
  const host = render(<ScriptNodeLeaf node={makeScriptNode({ kind: "script", scenes: [] })} onTryAction={noop} />);
  assert.equal([...host.querySelectorAll("button")].filter((b) => b.textContent?.includes("批量生图")).length, 0);
});

test("删镜后展示一键撤销条，点击撤销或 Ctrl+Z 精确复原镜头", () => {
  const initialContent: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [{
      id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
      shots: [shot("sh_1", 1, "雨夜开场"), shot("sh_2", 2, "人物登场")],
    }],
  };
  const node = makeScriptNode(initialContent);
  const host = render(<ScriptNodeLeaf node={node} onTryAction={noop} />);

  const deleteEvents = collectBoardEvents(() => {
    act(() => { (host.querySelector('[aria-label="删除第 1 镜"]') as HTMLButtonElement).click(); });
  });
  assert.equal(deleteEvents.length, 1);
  assert.ok(host.querySelector("[data-shot-undo-banner]")?.textContent?.includes("已删除镜头 #1"));

  const undoEvents = collectBoardEvents(() => {
    act(() => { (host.querySelector("[data-shot-undo-action]") as HTMLButtonElement).click(); });
  });
  assert.equal(undoEvents.length, 1);
  assert.deepEqual(
    undoEvents[0].content.scenes[0].shots.map((s) => [s.id, s.number, s.visual]),
    [["sh_1", 1, "雨夜开场"], ["sh_2", 2, "人物登场"]],
  );
  assert.equal(host.querySelector("[data-shot-undo-banner]"), null);
});

test("亮色对比：分镜镜行输入控件带语义边框与输入底色，场分组条带独立底色", () => {
  const host = render(
    <ScriptNodeLeaf
      node={makeScriptNode({
        kind: "script",
        scenes: [{
          id: "sc_1", heading: "INT. 书房 - 日", synopsis: "", body: "", characterRefs: [],
          shots: [shot("sh_1", 1, "阳光洒在桌面", 4)],
        }],
      })}
      onTryAction={noop}
    />,
  );
  const dialogue = host.querySelector('input[aria-label="第 1 镜台词"]')!;
  assert.ok(dialogue.className.includes("border-line-soft/80"), "镜行输入框应有显式边框");
  assert.ok(dialogue.className.includes("bg-surface-input/80"), "镜行输入框应与白卡底分离");
  assert.ok(!dialogue.className.includes("bg-surface-node"), "镜行输入框不得回退白底隐形样式");
  const sceneHeader = host.querySelector("section > div")!;
  assert.ok(sceneHeader.className.includes("bg-surface-hover/55"), "场分组条应与镜行白底区分");
});
