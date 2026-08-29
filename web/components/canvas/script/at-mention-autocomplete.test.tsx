/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { AtMentionAutocomplete, applyAtMention, atMentionQuery, filterAtMentionCandidates } from "./at-mention-autocomplete";
import { ScriptPanelExtrasContext, buildAtMentionCandidates } from "./script-panel-extras";
import { ShotPromptBlock } from "./shot-prompt-block";
import type { ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const candidates = [
  { id: "c1", label: "林晚", kind: "character" as const },
  { id: "s1", label: "便利店", kind: "scene" as const },
  { id: "k1", label: "构图A", kind: "composition" as const },
  { id: "st1", label: "Cyberpunk", kind: "style" as const },
];

test("atMentionQuery：光标前最近 @ 的连续词；空白/第二个 @ 作废、无 @ 为 null", () => {
  assert.equal(atMentionQuery("夜色，@林", 5), "林");
  assert.equal(atMentionQuery("夜色，@林晚 出手", 10), null); // @ 段后遇空白
  assert.equal(atMentionQuery("夜色，@甲@乙", 7), "乙"); // 取最近一个 @
  assert.equal(atMentionQuery("没有符号", 5), null);
  assert.equal(atMentionQuery("空查询 @", 5), "");
});

test("filterAtMentionCandidates：空查询全量、包含匹配大小写不敏感、上限 8", () => {
  assert.equal(filterAtMentionCandidates(candidates, "").length, 4);
  assert.deepEqual(filterAtMentionCandidates(candidates, "林").map((c) => c.id), ["c1"]);
  assert.deepEqual(filterAtMentionCandidates(candidates, "cyber").map((c) => c.id), ["st1"]);
  const nine = Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, label: `节点${i}`, kind: "style" as const }));
  assert.equal(filterAtMentionCandidates(nine, "").length, 8);
});

test("applyAtMention：@query 段替换为 @名称+空格，返回新光标", () => {
  assert.deepEqual(applyAtMention("画面：@林", 5, "林晚"), { text: "画面：@林晚 ", caret: 7 });
  assert.deepEqual(applyAtMention("结尾", 2, "林晚"), { text: "结尾@林晚 ", caret: 6 });
});

test("buildAtMentionCandidates：角色→场景（locationRef）→构图（image）→风格，按 id 去重先到先得", () => {
  const characterNodes = [
    { id: "c1", kind: "character", title: "林晚" },
    { id: "img1", kind: "image", title: "构图A", content: { kind: "image", url: "https://storage/k.png" } },
  ] as unknown as WorkflowNode[];
  const referenceOptions = [
    { id: "sc1", label: "便利店" },
    { id: "img1", label: "构图A" },
    { id: "st1", label: "冷色调", url: "https://storage/s.png" },
  ];
  const content: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [{ id: "s1", heading: "h", synopsis: "", body: "b", locationRef: "sc1", characterRefs: [], shots: [] }],
  };
  assert.deepEqual(buildAtMentionCandidates(content, characterNodes, referenceOptions), [
    { id: "c1", label: "林晚", kind: "character" },
    { id: "sc1", label: "便利店", kind: "scene" },
    { id: "img1", label: "构图A", kind: "composition" },
    { id: "st1", label: "冷色调", kind: "style" },
  ]);
});

test("建议条渲染：名称 + 类型徽章、高亮位 aria-selected", () => {
  const html = renderToStaticMarkup(<AtMentionAutocomplete candidates={candidates} activeIndex={1} onPick={() => {}} />);
  assert.equal((html.match(/data-at-mention-item=/gu) ?? []).length, 4);
  assert.equal((html.match(/aria-selected="true"/gu) ?? []).length, 1);
  for (const badge of ["角色", "场景", "构图", "风格"]) assert.ok(html.includes(badge));
});

test("ShotPromptBlock：输入 @ 弹候选、Enter 插入 @名称+空格、再 @ 全量、Esc 关闭", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const shot = { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] } as StoryboardShot;
  const setValue = (textarea: HTMLTextAreaElement, value: string, caret: number) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(textarea, value);
    textarea.setSelectionRange(caret, caret);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  };
  try {
    await act(async () => {
      root.render(
        <ScriptPanelExtrasContext.Provider value={{ atMentionCandidates: candidates }}>
          <ShotPromptBlock shot={shot} previewPrompt="夜景" onPatch={() => {}} />
        </ScriptPanelExtrasContext.Provider>,
      );
    });
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="生成提示词"]')!;
    await act(async () => { setValue(textarea, "夜景，@林", 5); });
    const items = container.querySelectorAll("[data-at-mention-item]");
    assert.equal(items.length, 1);
    assert.ok(items[0].textContent?.includes("林晚"));
    await act(async () => { textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    assert.equal(textarea.value, "夜景，@林晚 ");
    await act(async () => { setValue(textarea, "夜景，@林晚 @", 8); });
    assert.equal(container.querySelectorAll("[data-at-mention-item]").length, 4);
    await act(async () => { textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    assert.equal(container.querySelectorAll("[data-at-mention-item]").length, 0);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});
