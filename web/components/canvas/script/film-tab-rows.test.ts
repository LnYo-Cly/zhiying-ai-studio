import assert from "node:assert/strict";
import { test } from "vitest";

import { buildFilmRows } from "./film-tab-rows";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";

const shot = (n: number, patch: Partial<StoryboardShot> = {}): StoryboardShot => ({
  id: `sh_${n}`, number: n, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual: `画面${n}`, dialogue: "", sfx: "", durationSeconds: 3 + n, characterRefs: [], ...patch,
});
const content: ScriptNodeContentV2 = {
  kind: "script",
  scenes: [
    { id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [shot(2), shot(1)] },
    { id: "sc_2", heading: "INT. 走廊 - 日", synopsis: "", body: "", characterRefs: [], shots: [shot(3, { continuityFromPrev: "match-cut", firstFrameNodeId: "node_ff" })] },
  ],
};

test("buildFilmRows：全局镜号排序 + result 视频回查 + ready/转场/估算时长", () => {
  const media = (shotId: string) => shotId === "sh_2"
    ? [{ nodeId: "node_v1", url: "https://storage/v1.mp4", kind: "video", status: "success" }, { nodeId: "node_i1", url: "https://storage/i1.png", kind: "image", status: "success" }]
    : shotId === "sh_3" ? [{ nodeId: "node_v3", url: undefined, kind: "video", status: "generating" }] : [];
  const assetIdOfNode = (nodeId: string) => (nodeId === "node_v1" ? "asset_v1" : undefined);
  const rows = buildFilmRows(content, media, assetIdOfNode);
  assert.deepEqual(rows.map((r) => r.number), [1, 2, 3]);
  // ponytail：取第一个有 url 的视频候选；无 url / 无 assetId 均不 ready
  assert.equal(rows[1].videoNodeId, "node_v1");
  assert.equal(rows[1].assetId, "asset_v1");
  assert.equal(rows[1].ready, true);
  assert.equal(rows[0].ready, false);
  assert.equal(rows[2].ready, false);
  assert.equal(rows[2].transition, "match-cut");
  assert.equal(rows[0].transition, "cut");
  assert.equal(rows[0].durationSeconds, 4);
  assert.equal(rows[0].measured, false);
});
