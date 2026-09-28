import { describe, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));

import { api } from "@/lib/auth/auth-client";
import {
  deleteTranscription,
  fetchTranscription,
  formatSegmentTime,
  requestTranscription,
  transcriptionErrorMessage,
  type Transcript,
} from "./transcription";

const apiMock = vi.mocked(api);

const transcript: Transcript = {
  assetId: "ast_1",
  model: "XingChenAGI/XingChenASR-Diarize-V3.0",
  language: "zh",
  duration: 12.4,
  segments: [
    { id: "seg_0", start: 0, end: 3.24, text: "你好", speaker: "1" },
    { id: "seg_1", start: 3.24, end: 12.4, text: "世界" },
  ],
  createdAt: "2026-09-25T00:00:00Z",
  updatedAt: "2026-09-25T00:00:00Z",
};

const errWithCode = (code: string, message = "boom") => Object.assign(new Error(message), { code, status: 500 });

describe("transcription api", () => {
  test("requestTranscription POST 到契约路径并返回转写", async () => {
    apiMock.mockResolvedValue(transcript);
    const value = await requestTranscription("ast_1");
    expect(apiMock).toHaveBeenCalledWith("/api/v1/assets/ast_1/transcription", { method: "POST", body: {} });
    expect(value.segments).toHaveLength(2);
  });

  test("fetchTranscription GET / deleteTranscription DELETE 路径", async () => {
    apiMock.mockResolvedValue(transcript);
    await fetchTranscription("ast_1");
    expect(apiMock).toHaveBeenCalledWith("/api/v1/assets/ast_1/transcription");
    apiMock.mockResolvedValue(undefined);
    await deleteTranscription("ast_1");
    expect(apiMock).toHaveBeenCalledWith("/api/v1/assets/ast_1/transcription", { method: "DELETE" });
  });

  test("assetId 做 URL 编码", async () => {
    apiMock.mockResolvedValue(transcript);
    await fetchTranscription("ast/1 2");
    expect(apiMock).toHaveBeenCalledWith("/api/v1/assets/ast%2F1%202/transcription");
  });

  test("POST 拒绝 → asr_provider_rejected 透传", async () => {
    apiMock.mockRejectedValue(errWithCode("asr_provider_rejected", "quota exceeded"));
    const rejected = await requestTranscription("ast_1").catch((e: unknown) => e);
    expect(rejected).toMatchObject({ code: "asr_provider_rejected" });
  });

  test("GET 404 → transcript_not_found 透传", async () => {
    apiMock.mockRejectedValue(errWithCode("transcript_not_found", "nf"));
    const notFound = await fetchTranscription("ast_1").catch((e: unknown) => e);
    expect((notFound as { code?: string }).code).toBe("transcript_not_found");
  });

  test("响应缺 segments 结构 → provider_schema_invalid", async () => {
    apiMock.mockResolvedValue({ assetId: "ast_1", duration: 1 });
    const invalid = await fetchTranscription("ast_1").catch((e: unknown) => e);
    expect(invalid).toMatchObject({ code: "provider_schema_invalid" });
  });
});

describe("transcriptionErrorMessage", () => {
  test.each([
    ["transcript_not_found", "该资产还没有转写记录"],
    ["asset_not_transcribable", "该资产类型不支持转写（仅视频/音频资产可转写）"],
    ["asr_provider_unavailable", "转写服务暂时不可用，请稍后重试"],
    ["provider_schema_invalid", "转写服务返回了无法识别的结果格式"],
  ])("code %s → 友好文案", (code, copy) => {
    expect(transcriptionErrorMessage(errWithCode(code))).toBe(copy);
  });

  test("asr_provider_rejected 附带供应商透传 message", () => {
    expect(transcriptionErrorMessage(errWithCode("asr_provider_rejected", "quota exceeded")))
      .toBe("转写服务拒绝了本次请求：quota exceeded");
  });

  test("未知错误 → 兜底文案", () => {
    expect(transcriptionErrorMessage(new Error("x"))).toBe("操作失败，请稍后重试");
    expect(transcriptionErrorMessage(undefined)).toBe("操作失败，请稍后重试");
  });
});

describe("formatSegmentTime", () => {
  test.each([
    [0, "00:00.0"],
    [3.24, "00:03.2"],
    [61.95, "01:02.0"],
    [83.27, "01:23.3"],
    [-2, "00:00.0"],
  ])("%s → %s（mm:ss.d）", (seconds, expected) => {
    expect(formatSegmentTime(seconds)).toBe(expected);
  });
});
