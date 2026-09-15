import { expect, test } from "vitest";

import {
  appendCharacterLibraryNode,
  characterLibraryNodeConfig,
  CHARACTER_LIBRARY_RECENT_IDS,
  CHARACTER_LIBRARY_STATIC,
  createCharacterLibraryNode,
  filterCharacterLibrary,
} from "./character-library-static";
import { createEmptyWorkflow } from "./workflow-model";

test("静态角色集为每个角色提供四类预览引用和九宫格", () => {
  expect(CHARACTER_LIBRARY_STATIC.length).toBeLessThanOrEqual(8);
  for (const entry of CHARACTER_LIBRARY_STATIC) {
    expect(entry.id).toMatch(/^character_/u);
    expect(entry.tags.length).toBeGreaterThan(0);
    expect(entry.previewRefs.fullBody).toBeTruthy();
    expect(entry.previewRefs.faceCloseup).toBeTruthy();
    expect(entry.previewRefs.expressions).toHaveLength(9);
    expect(entry.previewRefs.multiView).toBeTruthy();
    expect(entry.halfBodyRef).toBeTruthy();
  }
});

test("角色筛选按标签和最近使用集合收窄静态集", () => {
  expect(filterCharacterLibrary(CHARACTER_LIBRARY_STATIC, { tag: "女主" }).map((entry) => entry.id)).toEqual([
    "character_sweet-girl",
    "character_cold-heiress",
    "character_ancient-heroine",
  ]);
  expect(filterCharacterLibrary(CHARACTER_LIBRARY_STATIC, { recentOnly: true }).map((entry) => entry.id)).toEqual([
    CHARACTER_LIBRARY_RECENT_IDS[0],
    CHARACTER_LIBRARY_RECENT_IDS[2],
    CHARACTER_LIBRARY_RECENT_IDS[1],
  ]);
  expect(filterCharacterLibrary(CHARACTER_LIBRARY_STATIC, { tag: "古风", recentOnly: true })).toEqual([]);
});

test("角色配置保留 id、名称、半身图和完整图集引用", () => {
  const entry = CHARACTER_LIBRARY_STATIC[0]!;
  const config = characterLibraryNodeConfig(entry);
  expect(config).toMatchObject({
    role: entry.id,
    characterId: entry.id,
    characterName: entry.name,
    portraitRef: entry.halfBodyRef,
  });
  expect(config.referenceSet).toHaveLength(12);
  expect(config.referenceSet).toEqual([
    entry.previewRefs.fullBody,
    entry.previewRefs.faceCloseup,
    ...entry.previewRefs.expressions,
    entry.previewRefs.multiView,
  ]);
});

test("追加角色节点走 character 模板并写入角色元数据", () => {
  const entry = CHARACTER_LIBRARY_STATIC[0]!;
  const empty = createEmptyWorkflow();
  const standalone = createCharacterLibraryNode(entry, { x: 120, y: 160 });
  const appended = appendCharacterLibraryNode(empty, entry, { x: 120, y: 160 });
  const node = appended.workflow.nodes.find((item) => item.id === appended.nodeId);

  expect(standalone.kind).toBe("character");
  expect(node).toBeDefined();
  expect(node?.title).toBe(entry.name);
  expect(node?.config.characterId).toBe(entry.id);
  expect(node?.config.characterName).toBe(entry.name);
  expect(node?.config.portraitRef).toBe(entry.halfBodyRef);
  expect(node?.config.referenceSet).toEqual(characterLibraryNodeConfig(entry).referenceSet);
});
