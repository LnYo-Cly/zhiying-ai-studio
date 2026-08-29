import assert from "node:assert/strict";
import { test } from "vitest";

import { buildFilmRows, filmAspectRatio, groupFilmScenes, shotRowTitle } from "./film-tab-rows";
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
  // 场归属随行透传（轨道分组/场内重排寻址用）
  assert.deepEqual(rows.map((r) => r.sceneId), ["sc_1", "sc_1", "sc_2"]);
  assert.equal(rows[2].sceneHeading, "INT. 走廊 - 日");
});

test("groupFilmScenes：按 sceneId 连续段分组，组内下标与 scene.shots 一致", () => {
  const rows = buildFilmRows(content, () => [], () => undefined);
  const groups = groupFilmScenes(rows);
  assert.deepEqual(groups.map((g) => g.sceneId), ["sc_1", "sc_2"]);
  assert.deepEqual(groups[0].rows.map((r) => r.number), [1, 2]);
  assert.deepEqual(groups[1].rows.map((r) => r.number), [3]);
  assert.equal(groups[0].heading, "INT. 天台 - 夜");
  // 场景注记：sc_1 的 shots 是 [shot(2), shot(1)]，全局排序后组内 [1, 2] 与重排寻址一致（renumber 后同序）
  assert.equal(content.scenes[0].shots.length, groups[0].rows.length);
});

test("buildFilmRows：配音回查优先 shot.audioNodeId 指定节点，台词透传", () => {
  const media = (shotId: string) => shotId === "sh_1"
    ? [
      { nodeId: "node_a_old", url: "https://storage/old.mp3", kind: "audio", status: "success" },
      { nodeId: "node_a_picked", url: "https://storage/picked.mp3", kind: "audio", status: "success" },
      { nodeId: "node_a_gen", url: undefined, kind: "audio", status: "generating" },
    ]
    : shotId === "sh_3" ? [{ nodeId: "node_a3", url: "https://storage/a3.mp3", kind: "audio", status: "success" }] : [];
  const assetIdOfNode = (nodeId: string) => (nodeId === "node_a_picked" || nodeId === "node_a3" ? `asset_${nodeId}` : undefined);
  const rows = buildFilmRows(
    { ...content, scenes: [{ ...content.scenes[0], shots: [shot(1, { dialogue: "天台台词", audioNodeId: "node_a_picked" })] }, ...content.scenes.slice(1)] },
    media,
    assetIdOfNode,
  );
  // audioNodeId 指定优先于候选顺序；未指定（sh_3）取第一个有 url 的候选；未就绪候选跳过
  assert.equal(rows.length, 2);
  assert.equal(rows[0].audioAssetId, "asset_node_a_picked");
  assert.equal(rows[0].dialogue, "天台台词");
  assert.equal(rows[1].audioAssetId, "asset_node_a3");
});

test("filmAspectRatio：读 content.aspectRatio，缺省 16:9", () => {
  assert.equal(filmAspectRatio(undefined), "16:9");
  assert.equal(filmAspectRatio({}), "16:9");
  assert.equal(filmAspectRatio({ aspectRatio: "9:16" }), "9:16");
  assert.equal(filmAspectRatio({ aspectRatio: "3:4" }), "3:4");
});

test("shotRowTitle：visual 首个语义段前 10 字，截断标点后内容，缺省「镜头 N」", () => {
  assert.equal(shotRowTitle({ number: 1, visual: "少女站在天台边缘，俯瞰城市灯火通明" }), "少女站在天台边缘");
  assert.equal(shotRowTitle({ number: 2, visual: "very long visual description here" }), "very");
  assert.equal(shotRowTitle({ number: 3, visual: "" }), "镜头 3");
  assert.equal(shotRowTitle({ number: 4, visual: "  " }), "镜头 4");
});
