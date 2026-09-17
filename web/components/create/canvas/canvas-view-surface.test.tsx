/** @vitest-environment jsdom */

import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { CanvasViewSurface } from "./canvas-view-surface";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("CanvasViewSurface", () => {
  test("keeps the workflow surface mounted while switching views", () => {
    let mounts = 0;
    let unmounts = 0;
    const workflow = (
      <StageProbe onMount={() => { mounts += 1; }} onUnmount={() => { unmounts += 1; }} />
    );
    render(<CanvasViewSurface view="workflow" workflow={workflow} storyboard={<div data-storyboard-content />} editing={<div />} worldbook={<div />} />);
    expect(document.querySelector("[data-canvas-workflow-surface]")).not.toBeNull();

    act(() => root?.render(<CanvasViewSurface view="storyboard" workflow={workflow} storyboard={<div data-storyboard-content />} editing={<div />} worldbook={<div />} />));
    expect(document.querySelector("[data-storyboard-content]")).not.toBeNull();
    expect(document.querySelector("[data-canvas-workflow-surface]")).not.toBeNull();
    expect(document.querySelector("[data-canvas-workflow-surface]")?.className).toContain("invisible");
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);

    act(() => root?.render(<CanvasViewSurface view="workflow" workflow={workflow} storyboard={<div />} editing={<div />} worldbook={<div />} />));
    expect(document.querySelector("[data-canvas-workflow-surface]")?.className).not.toContain("invisible");
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
  });
});

function StageProbe({ onMount, onUnmount }: { onMount: () => void; onUnmount: () => void }) {
  useEffect(() => {
    onMount();
    return onUnmount;
  }, [onMount, onUnmount]);
  return <div data-canvas-stage-probe />;
}

function render(element: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(element));
}
