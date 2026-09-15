import { createNodeFromTemplate, resolveSpawnPosition } from "./workflow-node-factory";
import { workflowNodeTemplateMap } from "./workflow-templates";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId, WorkflowPoint } from "./workflow-types";

export interface CharacterLibraryPreviewRefs {
  fullBody: string;
  faceCloseup: string;
  expressions: readonly string[];
  multiView: string;
}

export interface CharacterLibraryEntry {
  id: string;
  name: string;
  tags: readonly string[];
  description: string;
  previewRefs: CharacterLibraryPreviewRefs;
  halfBodyRef: string;
}

export const CHARACTER_LIBRARY_RECENT_IDS = [
  "character_sweet-girl",
  "character_cold-heiress",
  "character_ceo",
] as const;

export const CHARACTER_LIBRARY_FILTER_TAGS = [
  "全部",
  "女主",
  "男主",
  "女",
  "男",
  "现代",
  "古风",
] as const;

export const CHARACTER_LIBRARY_STATIC = [
  {
    id: "character_sweet-girl",
    name: "甜妹 / 清新少女",
    tags: ["女主", "女", "现代", "青年", "温柔"],
    description: "明亮又有一点小倔强的清新少女，适合都市成长与轻喜剧故事。",
    previewRefs: {
      fullBody: "sweet-girl-full-body",
      faceCloseup: "sweet-girl-face-closeup",
      expressions: [
        "sweet-girl-expression-01",
        "sweet-girl-expression-02",
        "sweet-girl-expression-03",
        "sweet-girl-expression-04",
        "sweet-girl-expression-05",
        "sweet-girl-expression-06",
        "sweet-girl-expression-07",
        "sweet-girl-expression-08",
        "sweet-girl-expression-09",
      ],
      multiView: "sweet-girl-multi-view",
    },
    halfBodyRef: "sweet-girl-half-body",
  },
  {
    id: "character_ceo",
    name: "霸总 / 精英大佬",
    tags: ["男主", "男", "现代", "成年", "克制"],
    description: "冷静、精准、习惯掌控全局的精英大佬，适合都市情感与商业博弈。",
    previewRefs: {
      fullBody: "ceo-full-body",
      faceCloseup: "ceo-face-closeup",
      expressions: [
        "ceo-expression-01",
        "ceo-expression-02",
        "ceo-expression-03",
        "ceo-expression-04",
        "ceo-expression-05",
        "ceo-expression-06",
        "ceo-expression-07",
        "ceo-expression-08",
        "ceo-expression-09",
      ],
      multiView: "ceo-multi-view",
    },
    halfBodyRef: "ceo-half-body",
  },
  {
    id: "character_gentleman",
    name: "温柔熟男 / 理想男友",
    tags: ["男主", "男", "现代", "成熟", "温柔"],
    description: "成熟可靠、情绪稳定的温柔熟男，适合细水长流的关系线。",
    previewRefs: {
      fullBody: "gentleman-full-body",
      faceCloseup: "gentleman-face-closeup",
      expressions: [
        "gentleman-expression-01",
        "gentleman-expression-02",
        "gentleman-expression-03",
        "gentleman-expression-04",
        "gentleman-expression-05",
        "gentleman-expression-06",
        "gentleman-expression-07",
        "gentleman-expression-08",
        "gentleman-expression-09",
      ],
      multiView: "gentleman-multi-view",
    },
    halfBodyRef: "gentleman-half-body",
  },
  {
    id: "character_cold-heiress",
    name: "清冷千金 / 白切黑女主",
    tags: ["女主", "女", "现代", "青年", "清冷"],
    description: "外表克制疏离，内心锋利清醒的清冷千金，适合悬疑与反转剧情。",
    previewRefs: {
      fullBody: "cold-heiress-full-body",
      faceCloseup: "cold-heiress-face-closeup",
      expressions: [
        "cold-heiress-expression-01",
        "cold-heiress-expression-02",
        "cold-heiress-expression-03",
        "cold-heiress-expression-04",
        "cold-heiress-expression-05",
        "cold-heiress-expression-06",
        "cold-heiress-expression-07",
        "cold-heiress-expression-08",
        "cold-heiress-expression-09",
      ],
      multiView: "cold-heiress-multi-view",
    },
    halfBodyRef: "cold-heiress-half-body",
  },
  {
    id: "character_ancient-hero",
    name: "古风男主 / 流浪剑客",
    tags: ["男主", "男", "古风", "青年", "孤勇"],
    description: "带着旧伤与秘密踏入江湖的流浪剑客，适合古装冒险与宿命叙事。",
    previewRefs: {
      fullBody: "ancient-hero-full-body",
      faceCloseup: "ancient-hero-face-closeup",
      expressions: [
        "ancient-hero-expression-01",
        "ancient-hero-expression-02",
        "ancient-hero-expression-03",
        "ancient-hero-expression-04",
        "ancient-hero-expression-05",
        "ancient-hero-expression-06",
        "ancient-hero-expression-07",
        "ancient-hero-expression-08",
        "ancient-hero-expression-09",
      ],
      multiView: "ancient-hero-multi-view",
    },
    halfBodyRef: "ancient-hero-half-body",
  },
  {
    id: "character_ancient-heroine",
    name: "古风女主 / 山间医者",
    tags: ["女主", "女", "古风", "青年", "清醒"],
    description: "行医山野、温柔而坚定的古风女主，适合群像、探案与成长叙事。",
    previewRefs: {
      fullBody: "ancient-heroine-full-body",
      faceCloseup: "ancient-heroine-face-closeup",
      expressions: [
        "ancient-heroine-expression-01",
        "ancient-heroine-expression-02",
        "ancient-heroine-expression-03",
        "ancient-heroine-expression-04",
        "ancient-heroine-expression-05",
        "ancient-heroine-expression-06",
        "ancient-heroine-expression-07",
        "ancient-heroine-expression-08",
        "ancient-heroine-expression-09",
      ],
      multiView: "ancient-heroine-multi-view",
    },
    halfBodyRef: "ancient-heroine-half-body",
  },
] satisfies readonly CharacterLibraryEntry[];

export function filterCharacterLibrary(
  entries: readonly CharacterLibraryEntry[],
  options: { tag?: string; recentOnly?: boolean; recentIds?: readonly string[] } = {},
): CharacterLibraryEntry[] {
  const tag = options.tag && options.tag !== "全部" ? options.tag : "";
  const recentIds = options.recentIds ?? CHARACTER_LIBRARY_RECENT_IDS;
  return entries.filter((entry) => (
    (!tag || entry.tags.includes(tag))
    && (!options.recentOnly || recentIds.includes(entry.id))
  ));
}

export function characterLibraryNodeConfig(entry: CharacterLibraryEntry): Record<string, string | string[]> {
  const referenceSet = [
    entry.previewRefs.fullBody,
    entry.previewRefs.faceCloseup,
    ...entry.previewRefs.expressions,
    entry.previewRefs.multiView,
  ];
  return {
    role: entry.id,
    characterId: entry.id,
    characterName: entry.name,
    referenceSet,
    portraitRef: entry.halfBodyRef,
  };
}

export function createCharacterLibraryNode(
  entry: CharacterLibraryEntry,
  position: WorkflowPoint,
  nodeId?: WorkflowNodeId,
): WorkflowNode {
  return createNodeFromTemplate(
    "character",
    position,
    {
      title: entry.name,
      summary: entry.description,
      detail: entry.description,
      tags: [...entry.tags],
      config: characterLibraryNodeConfig(entry),
    },
    nodeId,
  );
}

export function appendCharacterLibraryNode(
  workflow: WorkflowDocument,
  entry: CharacterLibraryEntry,
  position: WorkflowPoint,
): { workflow: WorkflowDocument; nodeId: WorkflowNodeId } {
  // I5：角色库落点同样走 (+40,+40) 阶梯错位（character 模板盒尺寸）。
  const template = workflowNodeTemplateMap.get("character");
  const resolved = template ? resolveSpawnPosition(workflow, position, template.box) : position;
  const node = createCharacterLibraryNode(entry, resolved);
  return {
    workflow: {
      ...workflow,
      updatedAt: new Date().toISOString(),
      nodes: [...workflow.nodes, node],
      edges: [...workflow.edges],
    },
    nodeId: node.id,
  };
}
