/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi, type Mock } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));
vi.mock("./shot-card", () => ({
  // 卡根由 ShotsTab 包裹层负责（tabIndex/键盘流）；这里只保留 data-shot-card 语义 + 视频/删除触发器
  ShotCard: (props: { shot: { id: string }; onGenerateVideo: (mode: string) => void; onDelete?: () => void }) => (
    <article data-shot-card={props.shot.id}>
      <button type="button" data-mock-video={props.shot.id} onClick={() => props.onGenerateVideo("first-frame")}>video</button>
      {props.onDelete ? <button type="button" data-mock-delete={props.shot.id} onClick={props.onDelete}>delete</button> : null}
    </article>
  ),
}));
vi.mock("./shots-compose-button", () => ({ ShotsComposeButton: () => null }));
vi.mock("./batch-quote-dialog", () => ({ BatchQuoteDialog: () => null }));

import { toast } from "@/components/ui/toast";
import { ShotsTab } from "./shots-tab";
import { FIRST_FRAME_MOTION_HINT } from "./shot-video-mode";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const baseShot: StoryboardShot = {
  id: "sh1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual: "雨中对峙", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
};
const makeContent = (shots: StoryboardShot[]): ScriptNodeContentV2 => ({
  kind: "script",
  scenes: [{ id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots }],
});

const noop = () => undefined;
const makeProps = (shots: StoryboardShot[]) => ({
  content: makeContent(shots),
  scriptNodeId: "node1",
  projectId: "p1",
  characterOptions: [],
  compositionImages: [],
  directorCaptures: [],
  pending: {} as Record<string, "image" | "video">,
  shotMedia: () => [] as { nodeId: string; url?: string; kind: string; status: string }[],
  onPatchShot: noop,
  onAddShot: noop,
  onGenerateFirstFrame: noop,
  onGenerateVideo: noop,
  onSelectCandidate: noop,
  onLocalEdit: noop,
  onMakeVariant: noop,
  onDeleteShot: noop,
  onClearSceneShots: noop,
  onApplyPrompts: noop,
});

test("键盘流：卡片包一层可聚焦根（tabIndex=-1）+ 视图切换组 ↑↓ 提示", () => {
  const html = renderToStaticMarkup(<ShotsTab {...makeProps([{ ...baseShot }, { ...baseShot, id: "sh2", number: 2 }])} />);
  assert.equal((html.match(/data-shot-card-item/gu) ?? []).length, 2);
  assert.ok(html.includes('tabindex="-1"'));
  assert.ok(html.includes('title="↑↓ 切换镜头"'));
});

test("键盘流：↑↓/J/K 卡片间移动、边界钳制；焦点在卡内按钮时归原生、Esc 回卡片根", async () => {
  Object.assign(window.HTMLElement.prototype, { scrollIntoView: () => undefined }); // jsdom 未实现
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  try {
    await act(async () => {
      root.render(<ShotsTab {...makeProps([{ ...baseShot }, { ...baseShot, id: "sh2", number: 2 }])} />);
    });
    const cards = Array.from(container.querySelectorAll<HTMLElement>("[data-shot-card-item]"));
    assert.equal(cards.length, 2);
    cards[0].focus();
    await act(async () => { key(cards[0], "ArrowDown"); });
    assert.equal(document.activeElement, cards[1]);
    await act(async () => { key(cards[1], "j"); });
    assert.equal(document.activeElement, cards[0]);
    await act(async () => { key(cards[0], "k"); });
    assert.equal(document.activeElement, cards[1]);
    await act(async () => { key(cards[1], "ArrowDown"); });
    assert.equal(document.activeElement, cards[1]); // 末行钳制
    // 焦点在卡内按钮：↑↓ 不劫持，Esc 回卡片根
    const btn = container.querySelector<HTMLButtonElement>("[data-mock-video='sh1']")!;
    btn.focus();
    await act(async () => { key(btn, "ArrowDown"); });
    assert.equal(document.activeElement, btn);
    await act(async () => { key(btn, "Escape"); });
    assert.equal(document.activeElement, cards[0]);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("I2V 运动提示：首帧类提交且无自定义提示词 → toast 引导；有 promptOverride 不打扰", async () => {
  const add = toast.add as unknown as Mock;
  add.mockClear();
  const onGenerateVideo = vi.fn();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<ShotsTab {...makeProps([{ ...baseShot }])} onGenerateVideo={onGenerateVideo} />);
    });
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-mock-video='sh1']")!.click(); });
    assert.equal(add.mock.calls.length, 1);
    assert.deepEqual(add.mock.calls[0], [{ title: FIRST_FRAME_MOTION_HINT }]);
    assert.equal(onGenerateVideo.mock.calls[0][2], "first-frame");

    add.mockClear();
    await act(async () => {
      root.render(<ShotsTab {...makeProps([{ ...baseShot, promptOverride: "自定义提示词" }])} onGenerateVideo={onGenerateVideo} />);
    });
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-mock-video='sh1']")!.click(); });
    assert.equal(add.mock.calls.length, 0);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("导入分镜入口 + 删镜一键撤销条（恢复原镜位置）", async () => {
  const onDeleteShot = vi.fn();
  const onRestoreContent = vi.fn();
  const onImportShots = vi.fn();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <ShotsTab
          {...makeProps([{ ...baseShot }, { ...baseShot, id: "sh2", number: 2, visual: "第二镜" }])}
          onDeleteShot={onDeleteShot}
          onRestoreContent={onRestoreContent}
          onImportShots={onImportShots}
        />,
      );
    });
    assert.ok(container.querySelector("[data-shots-import-trigger]"), "应显示导入分镜按钮");

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-mock-delete="sh1"]')!.click();
    });
    assert.equal(onDeleteShot.mock.calls.length, 1);
    const banner = container.querySelector("[data-shot-undo-banner]");
    assert.ok(banner?.textContent?.includes("已删除镜头 #1"));

    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-shot-undo-action]")!.click();
    });
    assert.equal(onRestoreContent.mock.calls.length, 1);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});
