/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { AssetboardAssetsTab, getAssetboardFolders } from "./assetboard-assets-tab";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const library: AssetLibrary = {
  schemaVersion: 1,
  projectId: "project_1",
  updatedAt: "",
  referenceImages: [{ id: "ref_style", kind: "reference-image", role: "style", label: "霓虹风格", uri: "", source: "uploaded", notes: "雨夜质感", tags: ["城市"] }],
  characters: [{ id: "character_hero", kind: "character", name: "林默", oneLine: "冷静的摄影师", visualIdentity: "黑色短发", personality: "克制", relationships: [], referenceImageIds: { front: "ref_none" as never, side: "ref_none" as never, back: "ref_none" as never, expressions: [], poses: [] }, costumeVariants: [], activeCostumeId: "costume_none" as never, injectionNotes: "", createdAt: "", updatedAt: "" }],
  scenes: [{ id: "scene_rooftop", kind: "scene", name: "天台", location: "城市天台", mood: "雨夜", lighting: "霓虹", style: "写实", backgroundRefId: "ref_none" as never, linkedCharacterIds: [], spatialRules: [], injectionNotes: "", createdAt: "", updatedAt: "" }],
  storyboardShots: [{ id: "shot_1", index: 1, title: "开场远景", prompt: "", characterIds: [], sceneId: "scene_rooftop", referenceImageIds: [], targetSeconds: 5, modelPreference: "auto" }],
};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("按 AssetLibrary 的真实集合生成文件夹树，并支持搜索过滤", () => {
  expect(getAssetboardFolders(library, "").map((folder) => [folder.id, folder.items.length])).toEqual([
    ["reference-images", 1],
    ["characters", 1],
    ["scenes", 1],
    ["storyboard-shots", 1],
  ]);
  const folders = getAssetboardFolders(library, "雨夜");
  expect(folders.map((folder) => folder.id)).toEqual(["reference-images", "scenes"]);
  expect(folders.flatMap((folder) => folder.items.map((item) => item.label))).toEqual(["霓虹风格", "天台"]);
});

test("资产页签只启用个人域，引用图可以传出放入画布动作", () => {
  const onCreateAssetNode = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AssetboardAssetsTab library={library} query="" onQueryChange={() => {}} onCreateAssetNode={onCreateAssetNode} />));

  expect(host?.querySelector<HTMLButtonElement>('[aria-label="资产域"] button:nth-child(2)')?.disabled).toBe(true);
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="将 霓虹风格 放入画布"]')?.click());
  expect(onCreateAssetNode).toHaveBeenCalledWith("ref_style");
});
