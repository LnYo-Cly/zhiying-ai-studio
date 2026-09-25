/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import type { ComposerDraft } from "@/lib/zhiying/studio-agent/types";
import { GENERATION_AUTO_ALLOW_KEY } from "./generation-confirm-prefs";
import { describeDraftParameters, GenerationConfirmCard } from "./generation-confirm-card";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  window.localStorage.clear();
});

function renderCard(props: Partial<Parameters<typeof GenerationConfirmCard>[0]> = {}) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <GenerationConfirmCard
        estimatedCredits={props.estimatedCredits === undefined ? 7 : props.estimatedCredits}
        balance={props.balance ?? 42}
        modelLabel={props.modelLabel}
        params={props.params}
        warnings={props.warnings}
        onConfirm={props.onConfirm ?? (() => undefined)}
        onCancel={props.onCancel ?? (() => undefined)}
      />,
    );
  });
  return container;
}

function draftWithParameters(parameters: Record<string, unknown>): ComposerDraft {
  return {
    schemaVersion: "1",
    projectId: "p",
    nodeId: "n",
    nodeKind: "video",
    modality: "video",
    operation: "generate",
    references: [],
    parameters,
    clientRequestId: "req",
  };
}

test("the card surfaces the estimated credit cost before submission", () => {
  const host = renderCard({ estimatedCredits: 7, balance: 42 });
  expect(host.querySelector("[data-confirm-cost]")?.textContent).toContain("7");
  expect(host.querySelector("[data-confirm-cost]")?.textContent).toContain("积分");
  expect(host.textContent).toContain("余额 42");
});

test("missing estimate degrades explicitly instead of inventing a number", () => {
  const host = renderCard({ estimatedCredits: null });
  expect(host.querySelector("[data-confirm-cost]")?.textContent).toContain("积分成本以提交时后端冻结为准");
  expect(host.querySelector("[data-confirm-cost]")?.textContent).not.toMatch(/\d+ 积分/);
});

test("auto-Allow toggle persists to the shared preference", () => {
  const host = renderCard();
  const toggle = host.querySelector<HTMLInputElement>("[data-confirm-auto-allow]");
  expect(toggle).not.toBeNull();
  expect(toggle?.checked).toBe(false);
  act(() => { toggle!.click(); });
  expect(window.localStorage.getItem(GENERATION_AUTO_ALLOW_KEY)).toBe("1");
  act(() => { toggle!.click(); });
  expect(window.localStorage.getItem(GENERATION_AUTO_ALLOW_KEY)).toBe("0");
});

test("a persisted auto-Allow renders the toggle already on", () => {
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  const host = renderCard();
  expect(host.querySelector<HTMLInputElement>("[data-confirm-auto-allow]")?.checked).toBe(true);
});

test("describeDraftParameters reads the settings payload into display rows", () => {
  const draft = draftWithParameters({
    generationType: "image-to-video",
    video: { generationType: "image-to-video", ratio: "9:16", quality: "720p", durationSeconds: 6, generateAudio: true, count: 2 },
    draft: true,
  });
  const rows = describeDraftParameters(draft);
  const asText = rows.map((row) => `${row.label} ${row.value}`);
  expect(asText).toContain("模式 草稿");
  expect(asText).toContain("生成方式 图生视频");
  expect(asText).toContain("比例 9:16");
  expect(asText).toContain("画质 720p");
  expect(asText).toContain("时长 6s");
  expect(asText).toContain("数量 2");
});
