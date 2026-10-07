import assert from "node:assert/strict";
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
  outputFormatsForInput,
  readConversionInput,
  sourceKindForFile,
} from "./media-conversion";
import type { WorkflowNode } from "./workflow-model";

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
