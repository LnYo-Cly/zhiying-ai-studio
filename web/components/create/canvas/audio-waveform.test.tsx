/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { AudioContentPreview } from "./audio-content-preview";
import { AudioWaveform } from "./audio-waveform";
import { loadAudioPeaks, waveformCacheKey } from "./audio-waveform-peaks";

// jsdom 没有 Web Audio：成功路径用桩，失败路径必须静默回退播放器。
type AudioContextStub = { decodeAudioData: (bytes: ArrayBuffer) => Promise<{ getChannelData: () => Float32Array }>; close: () => Promise<void> };

function stubAudioContext(samples: Float32Array | "reject") {
  class FakeAudioContext implements AudioContextStub {
    decodeAudioData = async () => {
      if (samples === "reject") throw new Error("decode failed");
      return { getChannelData: () => samples };
    };
    close = async () => {};
  }
  Object.defineProperty(window, "AudioContext", { configurable: true, writable: true, value: FakeAudioContext });
}

function stubFetch(ok = true) {
  const fetchMock = vi.fn(async () => ({ ok, arrayBuffer: async () => new ArrayBuffer(32) }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function flush() {
  await act(async () => {
    for (let tick = 0; tick < 8; tick++) await Promise.resolve();
  });
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "AudioContext");
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

test("波形按峰值画柱，播放进度分成已播/未播两段", () => {
  const host = render(<AudioWaveform peaks={[0, 0.5, 1]} progress={0.5} />);
  const svg = host.querySelector("[data-audio-waveform]")!;
  expect(svg.getAttribute("data-waveform-bars")).toBe("3");
  // 3 个峰值恒为 3 根柱，进度只改配色分组：progress=0.5 → 2 根已播 + 1 根未播。
  const groups = svg.querySelectorAll("g");
  expect(svg.querySelectorAll("rect")).toHaveLength(3);
  expect(groups[1].querySelectorAll("rect")).toHaveLength(2);
  expect(groups[0].querySelectorAll("rect")).toHaveLength(1);
});

test("缓存键：有资产 id 用 id，无 id 回落去 query 的路径（签名 token 不参与）", () => {
  expect(waveformCacheKey("asset_1", "https://cdn.example.test/a.mp3?e=1&s=abc")).toBe("asset_1");
  expect(waveformCacheKey(undefined, "https://cdn.example.test/a.mp3?e=1&s=abc")).toBe("https://cdn.example.test/a.mp3");
});

test("同一缓存键只解码一次", async () => {
  stubAudioContext(new Float32Array([0.2, -0.8, 0.4]));
  const fetchMock = stubFetch();
  const first = await loadAudioPeaks("cache-key-1", "https://cdn.example.test/cache.mp3");
  const second = await loadAudioPeaks("cache-key-1", "https://cdn.example.test/cache.mp3?sig=rotated");
  expect(first).toHaveLength(96);
  expect(second).toEqual(first);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("解码失败返回 null（不缓存、也不抛）", async () => {
  stubAudioContext("reject");
  stubFetch();
  expect(await loadAudioPeaks("cache-key-2", "https://cdn.example.test/broken.wav")).toBeNull();
});

test("无 Web Audio 环境（jsdom 默认）直接放弃解码", async () => {
  stubFetch();
  expect(await loadAudioPeaks("cache-key-3", "https://cdn.example.test/plain.wav")).toBeNull();
});

test("解码成功：音频卡显示真实波形", async () => {
  stubAudioContext(new Float32Array([0, 0.5, 1, 0.25]));
  stubFetch();
  const host = render(<AudioContentPreview src="https://cdn.example.test/ok.mp3" assetId="asset_ok" />);
  await flush();
  expect(host.querySelector("[data-audio-waveform]")).toBeTruthy();
  expect(host.querySelector("[data-audio-bars]")).toBeNull();
  expect(host.querySelector("[data-audio-player-preview]")).toBeTruthy();
});

test("解码失败：静默回退现有播放器与装饰柱", async () => {
  stubAudioContext("reject");
  stubFetch();
  const host = render(<AudioContentPreview src="https://cdn.example.test/down.mp3" assetId="asset_down" />);
  await flush();
  expect(host.querySelector("[data-audio-waveform]")).toBeNull();
  expect(host.querySelector("[data-audio-bars]")).toBeTruthy();
  const preview = host.querySelector("[data-audio-player-preview]")!;
  expect(preview.className).toContain("bg-transparent");
  expect(preview.className).not.toContain("bg-surface-deep");
});

test("点击音频波形区域可定位播放进度", async () => {
  stubAudioContext("reject");
  stubFetch();
  const host = render(<AudioContentPreview src="https://cdn.example.test/seek.mp3" assetId="asset_seek" />);
  await flush();
  const audio = host.querySelector("audio") as HTMLAudioElement;
  Object.defineProperty(audio, "duration", { configurable: true, value: 40 });
  act(() => { audio.dispatchEvent(new Event("loadedmetadata")); });
  const scrubber = host.querySelector("[data-audio-scrubber]") as HTMLDivElement;
  scrubber.getBoundingClientRect = () => ({ left: 10, top: 0, width: 100, height: 56, right: 110, bottom: 56, x: 10, y: 0, toJSON: () => ({}) }) as DOMRect;
  act(() => {
    scrubber.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 60 }));
  });
  expect(audio.currentTime).toBe(20);
  const bars = [...host.querySelectorAll<HTMLSpanElement>("[data-audio-bars] span")];
  expect(bars.length).toBeGreaterThan(2);
  expect(bars[0]!.classList.contains("bg-canvas-emphasis")).toBe(true);
  expect(bars.at(-1)!.classList.contains("bg-ink/30")).toBe(true);
  expect(bars.at(-1)!.style.opacity).toBe("0.75");
});
