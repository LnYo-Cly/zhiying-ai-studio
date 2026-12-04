/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test, vi } from "vitest";
import { StoryboardImportDialog } from "./storyboard-import-dialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount(ui: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  hosts.push({ host, root });
  return host;
}

function setTextarea(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

describe("StoryboardImportDialog", () => {
  test("粘贴 Markdown 表格后实时显示格式徽标、预览行，并按所选模式导入", () => {
    const onImport = vi.fn();
    const onClose = vi.fn();
    mount(
      <StoryboardImportDialog
        open
        existingShotCount={2}
        onImport={onImport}
        onClose={onClose}
      />,
    );

    const textarea = document.body.querySelector<HTMLTextAreaElement>("[data-import-textarea]")!;
    assert.ok(textarea, "应渲染导入文本框");

    const md = [
      "| 镜号 | 景别 | 运镜 | 画面 | 台词 | 角色 | 时长 |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| 1 | 全景 | 推镜 | 雨夜天台 | 结束了。 | 林晚 | 5s |",
      "| 2 | 特写 | 固定 | 手持怀表 | | 陈默 | 3s |",
    ].join("\n");

    act(() => { setTextarea(textarea, md); });

    assert.equal(document.body.querySelector("[data-import-format]")?.getAttribute("data-import-format"), "markdown");
    assert.equal(document.body.querySelector("[data-import-count]")?.getAttribute("data-import-count"), "2");
    assert.equal(document.body.querySelectorAll("[data-import-preview-row]").length, 2);

    // 切换为替换模式后提交
    act(() => {
      document.body.querySelector<HTMLButtonElement>('[data-import-mode="replace"]')!.click();
    });
    assert.ok(document.body.textContent?.includes("将覆盖当前 2 个已有镜头"));

    act(() => {
      document.body.querySelector<HTMLButtonElement>("[data-import-confirm]")!.click();
    });

    assert.equal(onImport.mock.calls.length, 1);
    assert.equal(onImport.mock.calls[0][0].length, 2);
    assert.equal(onImport.mock.calls[0][1], "replace");
    assert.equal(onClose.mock.calls.length, 1);
  });

  test("含回落告警的 CSV 展示告警徽标与告警明细", async () => {
    mount(
      <StoryboardImportDialog open existingShotCount={0} onImport={vi.fn()} onClose={vi.fn()} />,
    );
    const textarea = document.body.querySelector<HTMLTextAreaElement>("[data-import-textarea]")!;
    await act(async () => { setTextarea(textarea, "镜号,景别,画面,时长\n1,未知景别,天台雨夜,abc"); });

    assert.equal(document.body.querySelector("[data-import-format]")?.getAttribute("data-import-format"), "csv");
    assert.ok(document.body.querySelector("[data-import-warning-count]"));
    assert.ok(document.body.querySelector("[data-import-warnings]")?.textContent?.includes("未识别景别"));
  });
});
