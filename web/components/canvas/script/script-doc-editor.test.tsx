/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { ScriptDocEditor } from "./script-doc-editor";
import type { ScriptAgentBridge } from "@/lib/zhiying/script-doc";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import type { SceneSection, ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 缺 ProseMirror 需要的 Range/Rect API：补最小 stub 让 TipTap mount。
if (typeof Range !== "undefined" && !("getClientRects" in Range.prototype)) {
  // @ts-expect-error jsdom stub
  Range.prototype.getClientRects = () => [];
  // @ts-expect-error jsdom stub
  Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
}

const roots: Array<{ root: Root; container: HTMLElement }> = [];

afterEach(async () => {
  while (roots.length) {
    const { root, container } = roots.pop()!;
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

const contentWithDoc = (source: string): ScriptNodeContentV2 => ({
  kind: "script",
  screenplay: { format: "plain", source },
  scenes: [],
});

function mountEditor(props: Partial<Parameters<typeof ScriptDocEditor>[0]> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  const onChange = props.onChange ?? vi.fn();
  return { root, container, onChange };
}

test("设定 tab：空文档 → 「插入分节骨架」+「让 Agent 起草」入口", async () => {
  const { root, container } = mountEditor();
  const bridge: ScriptAgentBridge = { messages: [], locked: false, send: vi.fn() };
  await act(async () => {
    root.render(<ScriptDocEditor content={contentWithDoc("")} onChange={vi.fn()} bridge={bridge} onApplyScenes={() => {}} />);
  });
  assert.ok(container.textContent?.includes("插入分节骨架"));
  assert.ok(container.textContent?.includes("让 Agent 起草设定文档"));
});

test("已有文档 → 大纲侧栏列出分节标题 + ProseMirror 正文挂载", async () => {
  const { root, container } = mountEditor();
  const md = "## 故事大纲\n\n主角林晚重生复仇。\n\n## 人物小传\n\n- 林晚：将门嫡女";
  await act(async () => {
    root.render(<ScriptDocEditor content={contentWithDoc(md)} onChange={vi.fn()} onApplyScenes={() => {}} />);
  });
  const aside = container.querySelector("aside")!;
  assert.ok(aside.textContent?.includes("故事大纲"));
  assert.ok(aside.textContent?.includes("人物小传"));
  assert.ok(container.querySelector(".ProseMirror"));
});

test("「让 Agent 起草」→ 经 bridge.send 走真实会话通道", async () => {
  const { root, container } = mountEditor();
  const send = vi.fn();
  const bridge: ScriptAgentBridge = { messages: [], locked: false, send };
  await act(async () => {
    root.render(<ScriptDocEditor content={contentWithDoc("")} title="逆袭剧" onChange={vi.fn()} bridge={bridge} onApplyScenes={() => {}} />);
  });
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("让 Agent 起草"))?.click();
  });
  assert.equal(send.mock.calls.length, 1);
  assert.ok(String(send.mock.calls[0][0]).includes("逆袭剧"));
  assert.ok(String(send.mock.calls[0][0]).includes("## 故事大纲"));
});

test("「确认写第1集」→ send 发 episode prompt；回复到达 →「应用为场次」→ fountain 落场", async () => {
  const { root, container } = mountEditor();
  const applied: SceneSection[][] = [];
  const send = vi.fn();
  const replyMsg = { id: "a1", role: "assistant" as const, text: "INT. 天台 - 夜\n\n林晚推门而入。\n\nEXT. 街头 - 夜\n\n霓虹闪烁。" };
  const renderWith = (messages: AgentMessage[]) =>
    root.render(
      <ScriptDocEditor
        content={contentWithDoc("## 故事大纲\n复仇")}
        onChange={vi.fn()}
        bridge={{ messages, locked: false, send }}
        onApplyScenes={(scenes) => applied.push(scenes)}
      />,
    );
  await act(async () => renderWith([{ id: "u1", role: "user", text: "hi" }]));
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("第 1 集"))?.click();
  });
  assert.equal(send.mock.calls.length, 1);
  assert.ok(String(send.mock.calls[0][0]).includes("第 1 集"));

  // 回复到达（baseline 之后的 assistant 消息）
  await act(async () => renderWith([{ id: "u1", role: "user", text: "hi" }, { id: "u2", role: "user", text: "写第1集" }, replyMsg]));
  await act(async () => {
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("应用为剧本场次"))?.click();
  });
  assert.equal(applied.length, 1);
  assert.equal(applied[0].length, 2);
  assert.ok(applied[0][0].heading.startsWith("INT."));
  assert.ok(applied[0][1].heading.startsWith("EXT."));
});
