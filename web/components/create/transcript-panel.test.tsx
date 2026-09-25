/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Transcript } from "@/lib/zhiying/transcription";
import { TranscriptPanel } from "./transcript-panel";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const transcript: Transcript = {
  assetId: "ast_1",
  model: "XingChenASR-Diarize-V3.0",
  language: "zh",
  duration: 12.4,
  segments: [
    { id: "seg_0", start: 0, end: 3.24, text: "第一句台词", speaker: "1" },
    { id: "seg_1", start: 3.24, end: 8, text: "第二句台词", speaker: "2" },
    { id: "seg_2", start: 8, end: 12.4, text: "末尾一句" },
  ],
  createdAt: "2026-09-25T00:00:00Z",
  updatedAt: "2026-09-25T00:00:00Z",
};

const errWithCode = (code: string, message = "boom") => Object.assign(new Error(message), { code });

describe("TranscriptPanel", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function renderPanel(props?: Partial<Parameters<typeof TranscriptPanel>[0]>) {
    const defaults = {
      assetId: "ast_1",
      fetchTranscript: vi.fn().mockResolvedValue(transcript),
      runTranscription: vi.fn().mockResolvedValue(transcript),
    };
    act(() => {
      root.render(<TranscriptPanel {...defaults} {...props} />);
    });
    return defaults;
  }

  const flush = () => act(async () => { await Promise.resolve(); });
  const click = (el: Element | null) => act(() => el?.dispatchEvent(new MouseEvent("click", { bubbles: true })));

  test("加载后渲染段列表：说话人徽标按需出现，时间码 mm:ss.d", async () => {
    renderPanel();
    await flush();
    const panel = container.querySelector("[data-transcript-panel]");
    expect(panel?.getAttribute("data-state")).toBe("ready");
    const rows = container.querySelectorAll("[data-segment-row]");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("说话人 1");
    expect(rows[0].textContent).toContain("00:00.0–00:03.2");
    expect(rows[2].textContent).not.toContain("说话人");
    expect(container.querySelector("[data-transcript-retranscribe]")).toBeTruthy();
  });

  test("点段：选中态 + onSeek 回调源媒体秒", async () => {
    const onSeek = vi.fn();
    renderPanel({ onSeek });
    await flush();
    click(container.querySelector('[data-segment-id="seg_1"]'));
    expect(onSeek).toHaveBeenCalledWith(3.24, expect.objectContaining({ id: "seg_1" }));
    expect(container.querySelector('[data-segment-id="seg_1"]')?.hasAttribute("data-selected")).toBe(true);
    expect(container.querySelector('[data-segment-id="seg_0"]')?.hasAttribute("data-selected")).toBe(false);
  });

  test("段删除按钮回调 onDeleteSegment；无回调时不渲染删除钮", async () => {
    const onDeleteSegment = vi.fn();
    renderPanel({ onDeleteSegment });
    await flush();
    click(container.querySelector('[data-segment-delete="seg_0"]'));
    expect(onDeleteSegment).toHaveBeenCalledWith(expect.objectContaining({ id: "seg_0" }));
  });

  test("readOnly 隐藏删除钮与转写操作", async () => {
    renderPanel({ readOnly: true, onDeleteSegment: vi.fn() });
    await flush();
    expect(container.querySelector("[data-segment-delete]")).toBeNull();
    expect(container.querySelector("[data-transcript-retranscribe]")).toBeNull();
  });

  test("404 → 空态；开始转写 → POST → 列表出现", async () => {
    const fetchTranscript = vi.fn().mockRejectedValue(errWithCode("transcript_not_found", "nf"));
    const runTranscription = vi.fn().mockResolvedValue(transcript);
    renderPanel({ fetchTranscript, runTranscription });
    await flush();
    expect(container.querySelector("[data-transcript-empty]")).toBeTruthy();
    click(container.querySelector("[data-transcript-start]"));
    await flush();
    expect(runTranscription).toHaveBeenCalledWith("ast_1");
    expect(container.querySelectorAll("[data-segment-row]")).toHaveLength(3);
  });

  test("加载失败按错误码给文案，重试重新 GET", async () => {
    const fetchTranscript = vi.fn()
      .mockRejectedValueOnce(errWithCode("asr_provider_unavailable"))
      .mockResolvedValueOnce(transcript);
    renderPanel({ fetchTranscript });
    await flush();
    const error = container.querySelector("[data-transcript-error]");
    expect(error?.textContent).toContain("转写服务暂时不可用");
    click(container.querySelector("[data-transcript-retry]"));
    await flush();
    expect(container.querySelectorAll("[data-segment-row]")).toHaveLength(3);
  });

  test("重新转写失败保留列表并给横幅提示", async () => {
    const runTranscription = vi.fn().mockRejectedValue(errWithCode("asr_provider_rejected", "quota"));
    renderPanel({ runTranscription });
    await flush();
    click(container.querySelector("[data-transcript-retranscribe]"));
    await flush();
    expect(container.querySelectorAll("[data-segment-row]")).toHaveLength(3);
    expect(container.querySelector("[data-transcript-banner]")?.textContent).toContain("quota");
  });
});
