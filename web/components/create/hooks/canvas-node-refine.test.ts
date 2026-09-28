import assert from "node:assert/strict";
import { test } from "vitest";

import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { refineActionsFor, REFINE_PARSE_SHOTLIST } from "../canvas/node-refine-actions";
import { shotItemsToScriptContent } from "./canvas-node-refine";

function node(kind: WorkflowNode["kind"], content?: WorkflowNode["content"]): WorkflowNode {
  return {
    id: "node_1" as WorkflowNode["id"], kind, title: "n", subtitle: "", summary: "", detail: "",
    tags: [], metrics: [], actions: [], preview: { kind: "text" },
    box: { x: 0, y: 0, width: 240, height: 160 }, status: "success", config: {}, content,
  };
}

test("refineActionsFor：有视频内容的 video 节点暴露「解析→分镜」，其余不暴露", () => {
  const withVideo = node("video", { kind: "video", videoUrl: "https://x/v.mp4" });
  const actions = refineActionsFor(withVideo);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].id, REFINE_PARSE_SHOTLIST);
  assert.equal(actions[0].label, "解析→分镜");
  assert.equal(refineActionsFor(node("video", { kind: "video" })).length, 0);
  assert.equal(refineActionsFor(node("text", { kind: "text", body: "x" })).length, 0);
  assert.equal(refineActionsFor(node("image", { kind: "image", url: "u" })).length, 0);
});

test("shotItemsToScriptContent：枚举透传 + 中文标签回退 + 空 visual 丢弃 + 12 镜封顶", () => {
  const items = [
    { shotSize: "CU", cameraMove: "dolly-in", visual: "面部特写", dialogue: "走", durationSeconds: 4 },
    { shotSize: "全景", cameraMove: "跟拍", visual: "长街追逐" },
    { title: "空 visual 丢弃", shotSize: "MS" },
    ...Array.from({ length: 15 }, (_, i) => ({ visual: `镜头${i}`, shotSize: "WS" })),
  ];
  const content = shotItemsToScriptContent(items);
  assert.equal(content.kind, "script");
  const shots = content.scenes[0].shots;
  assert.equal(shots.length, 12); // 2 有效 + 15 中前 10
  assert.equal(shots[0].shotSize, "CU");
  assert.equal(shots[0].cameraMove, "dolly-in");
  assert.equal(shots[0].cameraAngle, "eye");
  assert.equal(shots[0].dialogue, "走");
  assert.equal(shots[0].durationSeconds, 4);
  assert.equal(shots[1].shotSize, "WS"); // 「全景」→ WS
  assert.equal(shots[1].cameraMove, "tracking"); // 「跟拍」→ tracking
  assert.equal(shots[1].durationSeconds, 5); // 缺省 5s
  shots.forEach((shot, i) => assert.equal(shot.number, i + 1));
  assert.equal(content.scenes[0].heading, "解析分镜");
});
