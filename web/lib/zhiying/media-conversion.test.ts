import assert from "node:assert/strict";
import type { WorkflowEdgeId } from "@/lib/zhiying/workflow-model";
import { describe, test } from "vitest";
import {
  BufferTarget,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  type DiscardedTrack,
} from "mediabunny";
import {
  buildConversionOptions,
  classifyConversionError,
  conversionOutputName,
  describeDiscardedTracks,
  executeMediaConversion,
  mapProgress,
  nodeConversionMediaSource,
  outputFormatsForInput,
  readConversionInput,
  readConversionOutput,
  resolveConversionInput,
  sourceKindForFile,
  syncMediaConversionInputs,
} from "./media-conversion";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowNode } from "./workflow-model";

// 纯映射层测试：不触发 WebCodecs/真实转码（execute 属浏览器路径）。

describe("buildConversionOptions：参数映射", () => {
  const source = { kind: "video" as const, blob: new Blob([new Uint8Array(8)], { type: "video/mp4" }) };

  test("mp4 → Mp4OutputFormat + BufferTarget 透传 + 关警告", () => {
    const target = new BufferTarget();
    const options = buildConversionOptions(source, { format: "mp4" }, target);
    assert.ok(options.input instanceof Input);
    assert.ok(options.output instanceof Output);
    assert.ok(options.output.format instanceof Mp4OutputFormat);
    assert.equal(options.output.target, target);
    assert.equal(options.showWarnings, false);
  });

  test("webm → WebMOutputFormat；video/audio 参数原样透传", () => {
    const options = buildConversionOptions(source, {
      format: "webm",
      video: { codec: "vp9", width: 1280 },
      audio: { codec: "opus" },
    }, new BufferTarget());
    assert.ok(options.output.format instanceof WebMOutputFormat);
    assert.deepEqual(options.video, { codec: "vp9", width: 1280 });
    assert.deepEqual(options.audio, { codec: "opus" });
  });

  test("图片输入或图片目标格式走不到容器路径", () => {
    assert.throws(
      () => buildConversionOptions({ kind: "image", blob: source.blob }, { format: "mp4" }, new BufferTarget()),
      /只处理媒体容器/,
    );
    assert.throws(
      () => buildConversionOptions(source, { format: "png" }, new BufferTarget()),
      /只处理媒体容器/,
    );
  });
});

describe("mapProgress：进度映射", () => {
  test("0..1 → 0..100 整数百分比，夹紧区间", () => {
    assert.deepEqual(mapProgress(0, 0), { percent: 0, processedSeconds: 0 });
    assert.equal(mapProgress(0.5, 2.5).percent, 50);
    assert.equal(mapProgress(1, 10).percent, 100);
    assert.equal(mapProgress(1.2, 0).percent, 100);
    assert.equal(mapProgress(-0.5, 0).percent, 0);
  });

  test("非数输入归零；processedTime 保留秒数", () => {
    assert.deepEqual(mapProgress(Number.NaN, 3.2), { percent: 0, processedSeconds: 3.2 });
    assert.equal(mapProgress(0.3, -1).processedSeconds, 0);
  });
});

describe("executeMediaConversion：取消接线", () => {
  test("abort 触发 cancel()，execute 抛 ConversionCanceledError", async () => {
    const controller = new AbortController();
    let cancelCalls = 0;
    let pauseSignal: AbortSignal | undefined;
    const fake = {
      execute: (options?: { pauseSignal?: AbortSignal }) => {
        pauseSignal = options?.pauseSignal;
        return new Promise<void>((_, reject) => {
          options?.pauseSignal?.addEventListener("abort", () => reject(new ConversionCanceledError()), { once: true });
        });
      },
      cancel: () => { cancelCalls += 1; return Promise.resolve(); },
    };
    const pending = executeMediaConversion(fake, controller.signal);
    controller.abort();
    await assert.rejects(pending, ConversionCanceledError);
    assert.equal(cancelCalls, 1);
    assert.equal(pauseSignal, controller.signal);
  });

  test("无 signal 时直接透传 execute 结果", async () => {
    let called = false;
    await executeMediaConversion({ execute: () => { called = true; return Promise.resolve(); }, cancel: () => Promise.resolve() });
    assert.equal(called, true);
  });
});

describe("classifyConversionError：错误分类", () => {
  test("ConversionCanceledError → canceled", () => {
    assert.equal(classifyConversionError(new ConversionCanceledError()).kind, "canceled");
  });

  test("isValid 类错误 → invalid", () => {
    assert.equal(classifyConversionError(new Error("Check the isValid field before executing")).kind, "invalid");
  });

  test("编解码/格式类错误 → unsupported", () => {
    assert.equal(classifyConversionError(new Error("no_encodable_target_codec: no codec")).kind, "unsupported");
    assert.equal(classifyConversionError(new Error("unsupported input format")).kind, "unsupported");
  });

  test("TypeError/读取类 → io；其余 → unknown", () => {
    assert.equal(classifyConversionError(new TypeError("fetch failed")).kind, "io");
    assert.equal(classifyConversionError(new Error("something odd")).kind, "unknown");
    assert.equal(classifyConversionError("裸字符串").kind, "unknown");
  });
});

describe("discardedTracks / 输入读取 / 文件名", () => {
  test("describeDiscardedTracks 把原因翻成中文标签并去重", () => {
    const tracks = [
      { reason: "undecodable_source_codec", track: null, trackOptions: {} },
      { reason: "undecodable_source_codec", track: null, trackOptions: {} },
      { reason: "no_encodable_target_codec", track: null, trackOptions: {} },
    ] as unknown as DiscardedTrack[];
    assert.equal(describeDiscardedTracks(tracks), "当前浏览器无法解码输入编码、目标格式无可编码编码器");
    assert.equal(describeDiscardedTracks([]), "");
  });

  test("readConversionInput 只认 content.data.input 的合法形态", () => {
    const base = { id: "node_1", kind: "media-conversion" } as const;
    assert.equal(readConversionInput({ ...base } as unknown as WorkflowNode), null);
    const valid = {
      ...base,
      content: { kind: "media-conversion", data: { input: { kind: "video", url: "blob:x", name: "a.mp4" } } },
    } as unknown as WorkflowNode;
    assert.deepEqual(readConversionInput(valid), { kind: "video", url: "blob:x", name: "a.mp4" });
    const bad = {
      ...base,
      content: { kind: "media-conversion", data: { input: { kind: "audio", url: "blob:x" } } },
    } as unknown as WorkflowNode;
    assert.equal(readConversionInput(bad), null);
  });

  test("outputFormatsForInput 按输入类型分发表", () => {
    assert.deepEqual(outputFormatsForInput("image").map((f) => f.id), ["png", "jpeg", "webp"]);
    assert.deepEqual(outputFormatsForInput("video").map((f) => f.id), ["mp4", "webm", "mov", "mkv"]);
  });

  test("conversionOutputName 换扩展名保留主名", () => {
    assert.equal(conversionOutputName("clip.final.MP4", "webm"), "clip.final.webm");
    assert.equal(conversionOutputName(undefined, "mp4"), "converted.mp4");
    assert.equal(conversionOutputName("  ", "mp4"), "converted.mp4");
  });

  test("sourceKindForFile 按 MIME 前缀，扩展名兜底", () => {
    assert.equal(sourceKindForFile({ type: "video/mp4", name: "a.bin" } as File), "video");
    assert.equal(sourceKindForFile({ type: "", name: "b.MKV" } as File), "video");
    assert.equal(sourceKindForFile({ type: "", name: "c.png" } as File), "image");
    assert.equal(sourceKindForFile({ type: "application/pdf", name: "d.pdf" } as File), null);
  });
});

describe("持久化输出契约：readConversionOutput", () => {
  const base = { id: "node_1", kind: "media-conversion" } as const;

  test("合法 output 全字段读出；缺/脏数据回落 null", () => {
    const node = {
      ...base,
      content: {
        kind: "media-conversion",
        data: { output: { kind: "video", url: "u://out", assetId: "a1", name: "o.mp4", mimeType: "video/mp4", sourceUrl: "u://in", at: "t" } },
      },
    } as unknown as WorkflowNode;
    assert.deepEqual(readConversionOutput(node), {
      kind: "video", url: "u://out", assetId: "a1", name: "o.mp4", mimeType: "video/mp4", sourceUrl: "u://in", at: "t",
    });
    assert.equal(readConversionOutput({ ...base } as unknown as WorkflowNode), null);
    const dirty = { ...base, content: { kind: "media-conversion", data: { output: { kind: "audio", url: "u" } } } } as unknown as WorkflowNode;
    assert.equal(readConversionOutput(dirty), null);
  });
});

describe("上游产出 → 转换输入", () => {
  function sourceNode(kind: "image" | "video" | "media-conversion" | "character", content: unknown): WorkflowNode {
    return {
      id: `node_src_${kind}`, kind, title: `上游${kind}`,
      subtitle: "", summary: "", detail: "", tags: [], metrics: [], actions: [],
      preview: { kind: "text", text: "" }, box: { x: 0, y: 0, width: 1, height: 1 },
      status: "default", config: {}, content: content as WorkflowNode["content"],
    };
  }

  test("image/video/链式 conversion/character/data 落点都解析出 {kind,url}", () => {
    assert.deepEqual(nodeConversionMediaSource(sourceNode("image", { kind: "image", url: "u://img" })), { kind: "image", url: "u://img", name: "上游image" });
    assert.deepEqual(nodeConversionMediaSource(sourceNode("video", { kind: "video", videoUrl: "u://vid" })), { kind: "video", url: "u://vid", name: "上游video" });
    const chained = sourceNode("media-conversion", { kind: "media-conversion", data: { output: { kind: "image", url: "u://conv", name: "o.png" } } });
    assert.deepEqual(nodeConversionMediaSource(chained), { kind: "image", url: "u://conv", name: "o.png" });
    const character = sourceNode("character", { kind: "character", profile: { previewUrl: "u://char" } });
    assert.equal(nodeConversionMediaSource(character)?.url, "u://char");
    // 无产出内容 → null（不伪造输入）
    assert.equal(nodeConversionMediaSource(sourceNode("image", { kind: "image" })), null);
    assert.equal(nodeConversionMediaSource(sourceNode("video", { kind: "video" })), null);
  });
});

describe("入边 → content.data.input 物化", () => {
  function workflowWithConversion() {
    const image = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 }, {
      content: { kind: "image", url: "u://src" },
      title: "素材图",
    });
    const conv = addWorkflowNode(image.workflow, "media-conversion", { x: 400, y: 0 });
    return { workflow: conv.workflow, sourceId: image.nodeId!, convId: conv.nodeId! };
  }

  test("连线后 input 写入 data.input；值相同不再写（幂等）", () => {
    const { workflow, sourceId, convId } = workflowWithConversion();
    const linked = connectWorkflowNodes(workflow, sourceId, convId);
    const synced = syncMediaConversionInputs(linked.workflow);
    assert.equal(synced.changed, true);
    const node = synced.workflow.nodes.find((n) => n.id === convId)!;
    assert.deepEqual(readConversionInput(node), { kind: "image", url: "u://src", name: "素材图" });
    assert.equal(syncMediaConversionInputs(synced.workflow).changed, false);
  });

  test("入边移除 → input 清空（不留陈旧输入）", () => {
    const { workflow, sourceId, convId } = workflowWithConversion();
    const linked = connectWorkflowNodes(workflow, sourceId, convId);
    const synced = syncMediaConversionInputs(linked.workflow);
    const unlinked = { ...synced.workflow, edges: [] };
    const cleared = syncMediaConversionInputs(unlinked);
    assert.equal(cleared.changed, true);
    const node = cleared.workflow.nodes.find((n) => n.id === convId)!;
    assert.equal(readConversionInput(node), null);
  });

  test("resolveConversionInput 取文档序第一条入边（maxInputs:1，多余边属脏数据）", () => {
    const { workflow, sourceId, convId } = workflowWithConversion();
    const second = addWorkflowNode(workflow, "video", { x: 0, y: 400 }, { content: { kind: "video", videoUrl: "u://v" } });
    const linked = connectWorkflowNodes(second.workflow, sourceId, convId);
    // 第二条入边绕过能力门禁直接构造（脏数据场景）：解析仍取文档序第一条
    const dirty = {
      ...linked.workflow,
      edges: [...linked.workflow.edges, {
        id: "edge_extra" as WorkflowEdgeId, kind: "reference" as const,
        source: { nodeId: second.nodeId!, side: "output" as const },
        target: { nodeId: convId, side: "input" as const },
        label: "", note: "",
      }],
    };
    const resolved = resolveConversionInput(dirty, convId);
    assert.equal(resolved?.url, "u://src");
  });
});
