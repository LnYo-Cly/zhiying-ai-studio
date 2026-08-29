// exportTimeline 命令编排单测：mock mediabunny 全模块 + stub OffscreenCanvas / OfflineAudioContext / WebCodecs。
// 断言 clip 顺序、in/out 裁剪参数、dissolve 重叠双路拉帧与 alpha 进度、BGM 平铺落位、进度回调序列。
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { canExportInBrowser, exportTimeline, EXPORT_FPS, type TimelineProject } from "@/lib/zhiying/timeline-export/export-timeline";

type FakeTrack = { type: "video" | "audio"; url: string };

const mb = vi.hoisted(() => {
  const state = {
    urlSources: [] as string[],
    inputs: 0,
    disposed: 0,
    tracks: {} as Record<string, { video: FakeTrack | null; audio: FakeTrack | null }>,
    audioChunks: {} as Record<string, { timestamp: number; buffer: { duration: number } }[]>,
    audioRanges: [] as Array<[number | undefined, number | undefined]>,
    canvasSinkOptions: [] as unknown[],
    canvasTimestamps: [] as number[][],
    canvasSeq: 0,
    videoAdds: [] as Array<[number, number]>,
    drawImages: [] as Array<{ alpha: number; canvas: unknown }>,
    videoTrackMeta: undefined as unknown,
    addedTracks: { video: 0, audio: 0 },
    starts: 0,
    finalizes: 0,
    cancels: 0,
    mp4Options: undefined as unknown,
    audioAdds: 0,
    sourceStarts: [] as number[],
    gainValues: [] as number[],
  };
  const reset = () => {
    state.urlSources = [];
    state.inputs = 0;
    state.disposed = 0;
    state.tracks = {};
    state.audioChunks = {};
    state.audioRanges = [];
    state.canvasSinkOptions = [];
    state.canvasTimestamps = [];
    state.canvasSeq = 0;
    state.videoAdds = [];
    state.drawImages = [];
    state.videoTrackMeta = undefined;
    state.addedTracks = { video: 0, audio: 0 };
    state.starts = 0;
    state.finalizes = 0;
    state.cancels = 0;
    state.mp4Options = undefined;
    state.audioAdds = 0;
    state.sourceStarts = [];
    state.gainValues = [];
  };

  class UrlSource {
    url: string;
    constructor(url: string) {
      this.url = url;
      state.urlSources.push(url);
    }
  }
  class Input {
    url: string;
    constructor(options: { source: UrlSource }) {
      this.url = options.source.url;
      state.inputs++;
    }
    async getPrimaryVideoTrack() {
      return state.tracks[this.url]?.video ?? null;
    }
    async getPrimaryAudioTrack() {
      return state.tracks[this.url]?.audio ?? null;
    }
    dispose() {
      state.disposed++;
    }
  }
  class CanvasSink {
    constructor(_track: FakeTrack, options: unknown) {
      state.canvasSinkOptions.push(options);
    }
    canvasesAtTimestamps(timestamps: number[]) {
      state.canvasTimestamps.push(timestamps);
      let i = 0;
      return {
        next: async () => {
          if (i >= timestamps.length) return { done: true, value: undefined };
          const timestamp = timestamps[i++];
          return { done: false, value: { canvas: { id: state.canvasSeq++ }, timestamp, duration: 1 / 30 } };
        },
        [Symbol.asyncIterator]() {
          return this;
        },
      };
    }
  }
  class CanvasSource {
    constructor(_canvas: unknown, _config: unknown) {}
    async add(timestamp: number, duration: number) {
      state.videoAdds.push([timestamp, duration]);
    }
    close() {}
  }
  class AudioBufferSink {
    track: FakeTrack;
    constructor(track: FakeTrack) {
      this.track = track;
    }
    buffers(start?: number, end?: number) {
      state.audioRanges.push([start, end]);
      const chunks = state.audioChunks[this.track.url] ?? [];
      return {
        async *[Symbol.asyncIterator]() {
          for (const chunk of chunks) yield chunk;
        },
      };
    }
  }
  class AudioBufferSource {
    async add(_buffer: unknown) {
      state.audioAdds++;
    }
    close() {}
  }
  class BufferTarget {
    buffer = new ArrayBuffer(8);
  }
  class Mp4OutputFormat {
    constructor(options: unknown) {
      state.mp4Options = options;
    }
  }
  class Output {
    addVideoTrack(_source: unknown, metadata: unknown) {
      state.videoTrackMeta = metadata;
      state.addedTracks.video++;
    }
    addAudioTrack() {
      state.addedTracks.audio++;
    }
    async start() {
      state.starts++;
    }
    async finalize() {
      state.finalizes++;
    }
    async cancel() {
      state.cancels++;
    }
  }
  class Quality {
    constructor(public options: unknown) {}
  }
  return {
    state,
    reset,
    Input,
    CanvasSink,
    CanvasSource,
    AudioBufferSink,
    AudioBufferSource,
    BufferTarget,
    Mp4OutputFormat,
    Output,
    Quality,
    UrlSource,
    ALL_FORMATS: [{}],
  };
});

vi.mock("mediabunny", () => mb);

class FakeOffscreenCanvas {
  constructor(public width: number, public height: number) {}
  getContext() {
    const ctx = {
      fillStyle: "",
      globalAlpha: 1,
      fillRect: () => undefined,
      drawImage: null as unknown as (canvas: unknown) => void,
    };
    ctx.drawImage = (canvas: unknown) => {
      mb.state.drawImages.push({ alpha: ctx.globalAlpha, canvas });
    };
    return ctx;
  }
}

class FakeOfflineAudioContext {
  sourceStarts = mb.state.sourceStarts;
  gainValues = mb.state.gainValues;
  constructor(public channels: number, public length: number, public sampleRate: number) {}
  createBufferSource() {
    return {
      buffer: null as unknown,
      connect: () => undefined,
      start: (when: number) => {
        this.sourceStarts.push(when);
      },
    };
  }
  createGain() {
    const gain = {
      gain: { value: 1 },
      connect: () => {
        this.gainValues.push(gain.gain.value);
      },
    };
    return gain;
  }
  async startRendering() {
    return { duration: this.length / this.sampleRate, numberOfChannels: this.channels };
  }
}

// c1 [0,2) cut → c2 [2,5) dissolve500ms → c3 [4.5,5.5)，总时长 5.5s = 165 帧
function makeProject(): TimelineProject {
  return {
    aspectRatio: "16:9",
    clips: [
      { assetId: "a1", srcUrl: "http://x/v1.mp4", inPoint: 1, outPoint: 3, transitionOut: "cut", transitionMs: 0 },
      { assetId: "a2", srcUrl: "http://x/v2.mp4", inPoint: 0.5, outPoint: 3.5, transitionOut: "dissolve", transitionMs: 500 },
      { assetId: "a3", srcUrl: "http://x/v3.mp4", inPoint: 0, outPoint: 1, transitionOut: "cut", transitionMs: 0 },
    ],
  };
}

function registerTracks(project: TimelineProject, withAudio: boolean) {
  for (const clip of project.clips) {
    mb.state.tracks[clip.srcUrl] = {
      video: { type: "video", url: clip.srcUrl },
      audio: withAudio ? { type: "audio", url: clip.srcUrl } : null,
    };
  }
}

beforeEach(() => {
  mb.reset();
  (globalThis as Record<string, unknown>).OffscreenCanvas = FakeOffscreenCanvas;
  (globalThis as Record<string, unknown>).OfflineAudioContext = FakeOfflineAudioContext;
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>).OffscreenCanvas;
  delete (globalThis as Record<string, unknown>).OfflineAudioContext;
  delete (globalThis as Record<string, unknown>).VideoEncoder;
  delete (globalThis as Record<string, unknown>).AudioEncoder;
});

describe("canExportInBrowser", () => {
  test("video+audio 都支持才返回 true", async () => {
    (globalThis as Record<string, unknown>).VideoEncoder = {
      isConfigSupported: vi.fn(async () => ({ supported: true })),
    };
    (globalThis as Record<string, unknown>).AudioEncoder = {
      isConfigSupported: vi.fn(async () => ({ supported: true })),
    };
    await expect(canExportInBrowser()).resolves.toBe(true);
  });

  test("audio 不支持返回 false", async () => {
    (globalThis as Record<string, unknown>).VideoEncoder = {
      isConfigSupported: vi.fn(async () => ({ supported: true })),
    };
    (globalThis as Record<string, unknown>).AudioEncoder = {
      isConfigSupported: vi.fn(async () => ({ supported: false })),
    };
    await expect(canExportInBrowser()).resolves.toBe(false);
  });

  test("缺少 WebCodecs 全局时返回 false", async () => {
    await expect(canExportInBrowser()).resolves.toBe(false);
  });
});

describe("exportTimeline", () => {
  test("按 clip 顺序开源、in/out 裁剪、165 帧 30fps 输出、dissolve 双路重叠混合", async () => {
    const project = makeProject();
    registerTracks(project, true);
    for (const clip of project.clips) {
      mb.state.audioChunks[clip.srcUrl] = [{ timestamp: clip.inPoint, buffer: { duration: clip.outPoint - clip.inPoint } }];
    }
    const progress: Array<{ phase: string; percent: number }> = [];

    const blob = await exportTimeline(project, (p) => progress.push(p));

    expect(blob.type).toBe("video/mp4");
    expect(mb.state.mp4Options).toEqual({ fastStart: "in-memory" });
    expect(mb.state.videoTrackMeta).toEqual({ frameRate: EXPORT_FPS });
    // clip 顺序：音频先行串行一遍，视频阶段再按时间轴顺序一遍
    expect(mb.state.urlSources).toEqual(["http://x/v1.mp4", "http://x/v2.mp4", "http://x/v3.mp4", "http://x/v1.mp4", "http://x/v2.mp4", "http://x/v3.mp4"]);
    expect(mb.state.disposed).toBe(mb.state.inputs); // 每个 Input 用完即关
    // 音频裁剪参数 = 各 clip 的 (inPoint, outPoint)
    expect(mb.state.audioRanges).toEqual([
      [1, 3],
      [0.5, 3.5],
      [0, 1],
    ]);
    // 视频裁剪参数：canvasesAtTimestamps 收到的本地时间戳列表（inPoint 起步、按 1/30 步进）
    expect(mb.state.canvasTimestamps).toHaveLength(3);
    const [ts1, ts2, ts3] = mb.state.canvasTimestamps;
    expect(ts1).toHaveLength(60);
    expect(ts2).toHaveLength(90);
    expect(ts3).toHaveLength(30);
    expect(ts1[0]).toBeCloseTo(1, 6);
    expect(ts2[0]).toBeCloseTo(0.5, 6);
    expect(ts3[0]).toBeCloseTo(0, 6);
    expect(ts2[1]).toBeCloseTo(0.5 + 1 / 30, 6);
    // CanvasSink 统一缩放到 1280x720 contain
    expect(mb.state.canvasSinkOptions[0]).toMatchObject({ width: 1280, height: 720, fit: "contain" });
    // 视频帧：165 帧、时间戳 0..164/30、每帧 1/30
    expect(mb.state.videoAdds).toHaveLength(165);
    expect(mb.state.videoAdds[0]).toEqual([0, 1 / 30]);
    expect(mb.state.videoAdds[164][0]).toBeCloseTo(164 / 30, 6);
    // dissolve 重叠 [4.5,5)：15 帧双路叠画，第二路 alpha 0→1 递增
    expect(mb.state.drawImages).toHaveLength(165 + 15);
    const fading = mb.state.drawImages.filter((d) => d.alpha < 1);
    expect(fading).toHaveLength(15);
    for (let i = 1; i < fading.length; i++) expect(fading[i].alpha).toBeGreaterThan(fading[i - 1].alpha);
    expect(fading[0].alpha).toBe(0);
    expect(fading[fading.length - 1].alpha).toBeCloseTo(14 / 30 / 0.5, 6);
    // 音轨：clip 原声存在 → 混音后单条音轨一次灌入
    expect(mb.state.addedTracks).toEqual({ video: 1, audio: 1 });
    expect(mb.state.audioAdds).toBe(1);
    // 进度序列：audio → video → finalize，末尾 100
    expect(progress[0]).toEqual({ phase: "audio", percent: 0 });
    expect(progress[progress.length - 1]).toEqual({ phase: "finalize", percent: 100 });
    expect(progress.filter((p) => p.phase === "video")).toHaveLength(165 + 1);
    expect(mb.state.finalizes).toBe(1);
    expect(mb.state.cancels).toBe(0);
  });

  test("BGM：offset 起播 + loop 平铺到总时长、volume 走增益", async () => {
    const project = makeProject();
    project.bgm = { srcUrl: "http://x/bgm.mp3", volume: 0.6, loop: true, offsetMs: 1000 };
    registerTracks(project, false); // clip 无原声，只有 BGM
    mb.state.tracks["http://x/bgm.mp3"] = { video: null, audio: { type: "audio", url: "http://x/bgm.mp3" } };
    mb.state.audioChunks["http://x/bgm.mp3"] = [{ timestamp: 0, buffer: { duration: 2 } }];

    await exportTimeline(project);

    // clip 无原声：只触发 BGM 整轨收集（无范围参数）
    expect(mb.state.audioRanges).toEqual([[undefined, undefined]]);
    // BGM 2s 循环，offset 1s：1s / 3s / 5s 三次落位（总时长 5.5s）
    const bgmStarts = mb.state.sourceStarts.filter((when) => [1, 3, 5].includes(when));
    expect(bgmStarts).toEqual([1, 3, 5]);
    expect(mb.state.gainValues.filter((v) => v === 0.6)).toHaveLength(3);
    expect(mb.state.addedTracks).toEqual({ video: 1, audio: 1 });
  });

  test("无任何音频时只出视频轨", async () => {
    const project = makeProject();
    registerTracks(project, false);
    await exportTimeline(project);
    expect(mb.state.addedTracks).toEqual({ video: 1, audio: 0 });
    expect(mb.state.audioAdds).toBe(0);
  });

  test("素材缺视频轨：报错并 cancel 输出", async () => {
    const project = makeProject();
    registerTracks(project, false);
    mb.state.tracks["http://x/v1.mp4"] = { video: null, audio: null };
    await expect(exportTimeline(project)).rejects.toThrow("素材没有视频轨");
    expect(mb.state.cancels).toBe(1);
    expect(mb.state.finalizes).toBe(0);
  });

  test("画幅解析：9:16→720x1280，4:3→960x720", async () => {
    const portrait = makeProject();
    portrait.aspectRatio = "9:16";
    registerTracks(portrait, false);
    await exportTimeline(portrait);
    expect(mb.state.canvasSinkOptions[0]).toMatchObject({ width: 720, height: 1280 });

    mb.reset();
    const pillarbox = makeProject();
    pillarbox.aspectRatio = "4:3";
    registerTracks(pillarbox, false);
    await exportTimeline(pillarbox);
    expect(mb.state.canvasSinkOptions[0]).toMatchObject({ width: 960, height: 720 });
  });
});
