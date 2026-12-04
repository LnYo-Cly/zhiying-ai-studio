/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn().mockResolvedValue([
    { id: "tts-1", displayName: "TTS Standard", enabled: true },
  ]),
}));
vi.mock("@/lib/zhiying/library-asset-api", () => ({
  updateProjectAsset: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { api } from "@/lib/auth/auth-client";
import { updateProjectAsset } from "@/lib/zhiying/library-asset-api";
import { BatchCharacterVoiceDialog } from "./batch-character-voice-dialog";
import {
  CHARACTER_VOICE_BIND_EVENT,
  persistCharacterVoiceBindings,
  type BatchVoiceCharacterItem,
} from "./batch-character-voice-utils";

const apiMock = vi.mocked(api);
const updateAssetMock = vi.mocked(updateProjectAsset);

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount(ui: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
  apiMock.mockReset();
  updateAssetMock.mockClear();
});

const CHARACTERS: BatchVoiceCharacterItem[] = [
  {
    nodeId: "c1",
    name: "林晚",
    currentBinding: { modelId: "tts-1", voice: "nova" },
    defaultAuditionLine: "今晚必须结束。",
    characterAssetId: "asset_c1",
  },
  {
    nodeId: "c2",
    name: "陈默",
    defaultAuditionLine: "别再回头了。",
  },
  {
    nodeId: "c3",
    name: "老周",
    defaultAuditionLine: "天快亮了。",
  },
];

describe("BatchCharacterVoiceDialog", () => {
  test("展示已绑定/未绑定状态、批量为未绑定角色生成试听（单行失败不阻断其余行）并应用绑定", async () => {
    apiMock
      .mockResolvedValueOnce({ audioBase64: "AAAA", format: "mp3" })
      .mockRejectedValueOnce(new Error("TTS 通道繁忙"));

    const onApplyBindings = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      mount(
        <BatchCharacterVoiceDialog
          open
          projectId="proj_1"
          characters={CHARACTERS}
          onApplyBindings={onApplyBindings}
          onClose={vi.fn()}
        />,
      );
    });

    const row1 = document.body.querySelector('[data-batch-voice-row="c1"]')!;
    const row2 = document.body.querySelector('[data-batch-voice-row="c2"]')!;
    assert.ok(row1.querySelector('[data-voice-status="bound"]')?.textContent?.includes("nova"));
    assert.ok(row2.querySelector('[data-voice-status="unbound"]')?.textContent?.includes("未绑定"));

    // 一键为未绑定角色批量生成试听：仅对 c2、c3 调用，跳过已绑定的 c1
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>("[data-batch-voice-generate-unbound]")!.click();
    });

    assert.equal(apiMock.mock.calls.length, 2);
    assert.equal((apiMock.mock.calls[0][1] as { body: { text: string } }).body.text, "别再回头了。");
    assert.equal((apiMock.mock.calls[1][1] as { body: { text: string } }).body.text, "天快亮了。");

    const audio2 = document.body.querySelector<HTMLAudioElement>('[data-batch-voice-audio="c2"]');
    assert.ok(audio2?.src.includes("data:audio/mp3;base64,AAAA"));
    const error3 = document.body.querySelector('[data-batch-voice-error="c3"]');
    assert.ok(error3?.textContent?.includes("TTS 通道繁忙"));

    // 单行应用绑定
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[data-batch-voice-apply-one="c2"]')!.click();
    });
    assert.equal(onApplyBindings.mock.calls.length, 1);
    assert.equal(onApplyBindings.mock.calls[0][0].c2.voice, "echo");
    assert.equal(onApplyBindings.mock.calls[0][0].c2.modelId, "tts-1");

    // 底部一键应用全部绑定
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>("[data-batch-voice-apply-all]")!.click();
    });
    assert.equal(onApplyBindings.mock.calls.length, 2);
    assert.deepEqual(Object.keys(onApplyBindings.mock.calls[1][0]).sort(), ["c1", "c2", "c3"]);
  });

  test("persistCharacterVoiceBindings：派发画布绑定事件并同步更新项目角色资产", async () => {
    const received: unknown[] = [];
    const onEvent = (e: Event) => received.push((e as CustomEvent).detail);
    window.addEventListener(CHARACTER_VOICE_BIND_EVENT, onEvent);
    try {
      const res = await persistCharacterVoiceBindings({
        projectId: "proj_1",
        characters: CHARACTERS,
        bindings: { c1: { modelId: "tts-1", voice: "shimmer" }, c2: { modelId: "tts-1", voice: "echo" } },
      });
      assert.equal(res.appliedCount, 2);
      assert.equal(res.syncedAssets, 1); // 仅 c1 有 characterAssetId
      assert.equal(res.failedAssets, 0);
      assert.equal(received.length, 1);
      assert.equal(updateAssetMock.mock.calls.length, 1);
      assert.equal(updateAssetMock.mock.calls[0][1], "asset_c1");
    } finally {
      window.removeEventListener(CHARACTER_VOICE_BIND_EVENT, onEvent);
    }
  });
});
