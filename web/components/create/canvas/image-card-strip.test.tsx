/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { WorkflowImageAsset } from "@/lib/zhiying/workflow-model";
import { ImageCardStrip } from "./image-card-strip";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("ImageCardStrip", () => {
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

  test("renders independent loading, error, and success slots", async () => {
    const assets: WorkflowImageAsset[] = [
      { url: "", status: "loading" },
      { url: "", status: "error", errorDetails: "内容审核拒绝" },
      { url: "https://cdn.example/ok.png", status: "success" },
    ];

    await act(async () => {
      root.render(<ImageCardStrip assets={assets} index={2} assetIds={["asset_1", "asset_2", "asset_3"]} nodeId="node_1" onPick={() => undefined} />);
    });

    expect(container.querySelector('[aria-label="第 1 张生成中"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="重试第 2 张"]')).not.toBeNull();
    expect(container.querySelector('img[src="https://cdn.example/ok.png"]')).not.toBeNull();
  });

  test("dispatches retry and delete events with the failed slot index", async () => {
    const events: Array<{ type: string; index?: number }> = [];
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ index?: number }>).detail;
      events.push({ type: event.type, index: detail?.index });
    };
    window.addEventListener("zhiying:canvas-retry-image", onEvent);
    window.addEventListener("zhiying:canvas-delete-image", onEvent);

    try {
      await act(async () => {
        root.render(
          <ImageCardStrip
            assets={[{ url: "", status: "error" }]}
            index={0}
            assetIds={["asset_1"]}
            nodeId="node_1"
            onPick={() => undefined}
          />,
        );
      });
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label="重试第 1 张"]')?.click();
        container.querySelector<HTMLButtonElement>('[aria-label="删除第 1 张"]')?.click();
      });
    } finally {
      window.removeEventListener("zhiying:canvas-retry-image", onEvent);
      window.removeEventListener("zhiying:canvas-delete-image", onEvent);
    }

    expect(events).toEqual([
      { type: "zhiying:canvas-retry-image", index: 0 },
      { type: "zhiying:canvas-delete-image", index: 0 },
    ]);
  });
});
