/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";

import { RouteEditor, RoutePlayer } from "./components";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route = {
  id: "route-render",
  characterId: "char_default_a",
  interpolationType: "catmull-rom" as const,
  loop: true,
  duration: 4,
  points: [
    { id: "start", position: [0, 0, 0] as [number, number, number], timestamp: 0, poseId: "walk" },
    { id: "end", position: [2, 0, -3] as [number, number, number], timestamp: 1 },
  ],
};

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.replaceChildren();
});

function renderIntoDocument(element: React.ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(element));
  return container;
}

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (!setter) throw new Error("Expected a value setter");

  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

test("route editor renders saved points and an empty character route", () => {
  const savedRoute = renderToStaticMarkup(<RouteEditor characterId="char_default_a" initialRoute={route} />);
  const emptyRoute = renderToStaticMarkup(<RouteEditor characterId="char_other" initialRoute={route} />);

  assert.match(savedRoute, /路线编辑器/);
  assert.match(savedRoute, /\(0\.00, 0\.00, 0\.00\)/);
  assert.match(savedRoute, /walk/);
  assert.match(savedRoute, /2 点/);
  assert.match(savedRoute, /预计时长/);
  assert.match(emptyRoute, /暂无路线点，点击下方按钮添加/);
});

test("route player renders both playback states and route timing", () => {
  const stopped = renderToStaticMarkup(<RoutePlayer route={route} isPlaying={false} />);
  const playing = renderToStaticMarkup(<RoutePlayer route={route} isPlaying />);

  assert.match(stopped, /▶/);
  assert.match(playing, /⏸/);
  assert.match(stopped, /0s \/ 4s/);
  assert.match(stopped, /catmull-rom/);
  assert.match(stopped, /循环/);
});

test("route editor commits point, timing, interpolation, loop, and duration edits", () => {
  const onRouteChange = vi.fn();
  const container = renderIntoDocument(
    <RouteEditor characterId="char_default_a" initialRoute={route} onRouteChange={onRouteChange} />
  );
  const coordinate = container.querySelector<HTMLInputElement>('input[aria-label="3D 坐标"]');
  const timestamp = container.querySelector<HTMLInputElement>('input[aria-label="路线点 1 的时间比例"]');
  const pose = container.querySelector<HTMLInputElement>('input[aria-label="路线点 1 的姿态 ID"]');
  const duration = container.querySelector<HTMLInputElement>('input[aria-label="路线时长（秒）"]');
  const interpolation = container.querySelector<HTMLElement>('[role="combobox"]');
  const loop = container.querySelector<HTMLInputElement>('input[type="checkbox"]');

  if (!coordinate || !timestamp || !pose || !duration || !interpolation || !loop) throw new Error("Expected route controls");

  setInputValue(coordinate, "1, 2, 3");
  expect(onRouteChange).toHaveBeenLastCalledWith(expect.objectContaining({ points: expect.arrayContaining([
    expect.objectContaining({ position: [1, 2, 3] }),
  ]) }));
  setInputValue(coordinate, "not-a-position");
  act(() => coordinate.dispatchEvent(new FocusEvent("blur", { bubbles: true })));

  setInputValue(timestamp, "0.2");
  setInputValue(pose, "run");
  setInputValue(pose, "");
  act(() => interpolation.click());
  const linearOption = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((el) => el.textContent?.includes("Linear"));
  if (!linearOption) throw new Error("Expected interpolation option");
  act(() => linearOption.click());
  act(() => loop.click());
  setInputValue(duration, "6");
  setInputValue(duration, "0");

  expect(onRouteChange).toHaveBeenLastCalledWith(expect.objectContaining({
    interpolationType: "linear",
    loop: false,
    duration: 6,
    points: expect.arrayContaining([expect.objectContaining({ timestamp: 0, poseId: undefined })]),
  }));
});

test("route editor adds and removes points while route player emits user actions", () => {
  const onRouteChange = vi.fn();
  const container = renderIntoDocument(
    <RouteEditor characterId="char_default_a" initialRoute={route} onRouteChange={onRouteChange} />
  );
  const pointButton = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "1");
  const addButton = Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes("添加路线点"));
  if (!pointButton || !addButton) throw new Error("Expected point controls");

  act(() => pointButton.click());
  act(() => addButton.click());
  expect(onRouteChange).toHaveBeenLastCalledWith(expect.objectContaining({ points: expect.any(Array) }));
  expect(onRouteChange.mock.lastCall?.[0].points).toHaveLength(3);

  const deleteButtons = Array.from(container.querySelectorAll("button")).filter((button) => button.textContent === "×");
  act(() => deleteButtons.at(-1)?.click());
  expect(onRouteChange.mock.lastCall?.[0].points).toHaveLength(2);

  const onPlayStateChange = vi.fn();
  const onProgressChange = vi.fn();
  const player = renderIntoDocument(
    <RoutePlayer route={route} isPlaying={false} onPlayStateChange={onPlayStateChange} onProgressChange={onProgressChange} />
  );
  const playButton = player.querySelector<HTMLButtonElement>("button");
  const slider = player.querySelector<HTMLInputElement>('input[type="range"]');
  if (!playButton || !slider) throw new Error("Expected player controls");

  act(() => playButton.click());
  setInputValue(slider, "50");
  expect(onPlayStateChange).toHaveBeenCalledWith(true);
  expect(onProgressChange).toHaveBeenCalledWith(0.5);
});
