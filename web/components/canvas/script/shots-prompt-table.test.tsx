/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => [
    { id: "seedance-pro", displayName: "Seedance Pro", enabled: true, modality: "video" },
    { id: "kling-off", displayName: "Kling Off", enabled: false, modality: "video" },
  ]),
}));

import { toast } from "@/components/ui/toast";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { ScriptPanelExtrasContext } from "./script-panel-extras";
import { ShotsPromptTable } from "./shots-prompt-table";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const content: ScriptNodeContentV2 = {
  kind: "script",
  aspectRatio: "16:9",
  scenes: [
    {
      id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
      shots: [{ id: "sh1", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "static", visual: "少女站在天台边缘，风很大", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: ["char_1"], compositionRefNodeIds: ["img_9", "gone_1"] }],
    },
    {
      id: "sc2", heading: "EXT. 巷口 - 日", synopsis: "", body: "", characterRefs: [], locationRef: "loc_1", locationRefAsReference: true,
      shots: [{ id: "sh2", number: 2, shotSize: "CU", cameraAngle: "low", cameraMove: "dolly-in", visual: "风掀起衣角", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [] }],
    },
  ],
};

async function render(media: Record<string, { nodeId: string; kind: string; status: string; url?: string }[]> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <ScriptPanelExtrasContext.Provider value={{ shotRefNodeIds: new Set(["char_1", "img_9", "loc_1"]) }}>
        <ShotsPromptTable content={content} scriptNodeId="script_1" shotMedia={(shotId) => media[shotId] ?? []} />
      </ScriptPanelExtrasContext.Provider>,
    );
    await Promise.resolve();
  });
}

test("顶栏摘要：真实分镜数 + 默认选中的启用模型 + 画幅；素材就绪状态真实计数", async () => {
  await render();
  const summary = host!.querySelector("[data-shot-batch-summary]")!;
  assert.equal(summary.textContent, "2个分镜已接 Seedance Pro + 16:9");
  // sh1 两个有效 ref（gone_1 不在画布有效集被过滤），sh2 一个场级 ref → 无未接参考
  assert.ok(host!.textContent!.includes("素材齐备"));
  assert.ok(host!.textContent!.includes("未启动生成"));
});

test("表格列：EP/镜头号/镜头名/节点ID/时长/参考图数；已关联镜显示节点 id 尾段", async () => {
  await render({ sh1: [{ nodeId: "node_video_abc123", kind: "video", status: "default" }] });
  const cellsOf = (shotId: string) => [...host!.querySelectorAll(`[data-shot-prompt-row="${shotId}"] td`)].map((td) => td.textContent);
  const r1 = cellsOf("sh1");
  assert.deepEqual([r1[0], r1[1], r1[4]], ["EP01", "#1", "5s"]);
  assert.equal(r1[2], "少女站在天台边缘"); // 镜头名 = visual 首段截断
  assert.equal(r1[3], "…abc123");
  assert.equal(r1[5], "2 张"); // char_1 + img_9（gone_1 无效被过滤）
  const r2 = cellsOf("sh2");
  assert.deepEqual([r2[0], r2[3], r2[5]], ["EP02", "—", "1 张"]); // sc2 locationRefAsReference 计入
});

test("「创建视频节点」派发真实批量事件：items 带 shotId/prompt/引用，modelId/ratio 来自批量栏", async () => {
  await render();
  const seen: { items?: { shotId: string; refNodeIds?: string[]; durationSeconds?: number }[]; modelId?: string; ratio?: string; scriptNodeId?: string } = {};
  window.addEventListener("zhiying:shot-node-batch", (e) => {
    const d = (e as CustomEvent).detail;
    Object.assign(seen, { items: d.items, modelId: d.modelId, ratio: d.ratio, scriptNodeId: d.scriptNodeId });
    window.dispatchEvent(new CustomEvent("zhiying:shot-node-batch-done", { detail: { marker: d.marker, created: 2, nodeIds: ["a", "b"] } }));
  });
  const btn = host!.querySelector<HTMLButtonElement>("[data-shot-batch-create]")!;
  assert.equal(btn.textContent, "创建视频节点（2）");
  await act(async () => { btn.click(); await Promise.resolve(); });
  assert.equal(seen.scriptNodeId, "script_1");
  assert.equal(seen.modelId, "seedance-pro");
  assert.equal(seen.ratio, "16:9");
  assert.equal(seen.items!.length, 2);
  assert.equal(seen.items![0].shotId, "sh1");
  assert.deepEqual(seen.items![0].refNodeIds, ["char_1", "img_9"]);
  assert.equal(seen.items![1].durationSeconds, 4);
  await vi.waitFor(() => {
    assert.ok((toast.add as ReturnType<typeof vi.fn>).mock.calls.some((call) => String(call[0]?.title).includes("已创建 2 个视频节点")));
  });
});
