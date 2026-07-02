export const ASSET_LIBRARY_SCHEMA_VERSION = 1 as const;

export const ASSET_LIBRARY_STORAGE_KEY = "zhiying:m1:asset-library:v1";

export type AssetId = string;
export type CharacterId = `character_${string}`;
export type SceneId = `scene_${string}`;
export type ReferenceImageId = `ref_${string}` | `frame_${string}`;
export type CostumeId = `costume_${string}`;
export type StoryboardShotId = `shot_${string}`;

export type ReferenceImageRole =
  | "character-front"
  | "character-side"
  | "character-back"
  | "expression"
  | "pose"
  | "costume"
  | "scene-background"
  | "style"
  | "first-frame"
  | "tail-frame"
  | "generic";

export type SourceKind = "local-draft" | "uploaded" | "generated" | "external-url";

export type VideoModelPreference = "auto" | "seedance" | "kling";

export interface ReferenceImageAsset {
  id: ReferenceImageId;
  kind: "reference-image";
  role: ReferenceImageRole;
  label: string;
  uri: string;
  source: SourceKind;
  notes?: string;
  tags: string[];
}

export interface CostumeVariant {
  id: CostumeId;
  name: string;
  visualNotes: string;
  referenceImageIds: ReferenceImageId[];
}

export interface VoicePointer {
  provider: "todo" | "cosyvoice" | "minimax" | "elevenlabs" | "doubao" | "custom";
  voiceId: string;
  notes?: string;
}

export interface CharacterCard {
  id: CharacterId;
  kind: "character";
  name: string;
  oneLine: string;
  visualIdentity: string;
  personality: string;
  relationships: string[];
  referenceImageIds: {
    front: ReferenceImageId;
    side: ReferenceImageId;
    back: ReferenceImageId;
    expressions: ReferenceImageId[];
    poses: ReferenceImageId[];
  };
  costumeVariants: CostumeVariant[];
  activeCostumeId: CostumeId;
  voice?: VoicePointer;
  injectionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SceneCard {
  id: SceneId;
  kind: "scene";
  name: string;
  location: string;
  mood: string;
  lighting: string;
  style: string;
  backgroundRefId: ReferenceImageId;
  linkedCharacterIds: CharacterId[];
  spatialRules: string[];
  injectionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoryboardShot {
  id: StoryboardShotId;
  index: number;
  title: string;
  prompt: string;
  characterIds: CharacterId[];
  sceneId: SceneId;
  referenceImageIds: ReferenceImageId[];
  incomingFrameRefId?: ReferenceImageId;
  expectedTailFrameRefId?: ReferenceImageId;
  targetSeconds: number;
  modelPreference: VideoModelPreference;
}

export interface AssetLibrary {
  schemaVersion: typeof ASSET_LIBRARY_SCHEMA_VERSION;
  projectId: string;
  updatedAt: string;
  referenceImages: ReferenceImageAsset[];
  characters: CharacterCard[];
  scenes: SceneCard[];
  storyboardShots: StoryboardShot[];
}

export interface GenerationReferencePackage {
  shot: Pick<
    StoryboardShot,
    "id" | "index" | "title" | "prompt" | "targetSeconds" | "modelPreference"
  >;
  characters: Array<{
    id: CharacterId;
    name: string;
    visualIdentity: string;
    activeCostume?: CostumeVariant;
    references: ReferenceImageAsset[];
    injectionNotes: string;
  }>;
  scene?: {
    id: SceneId;
    name: string;
    location: string;
    mood: string;
    lighting: string;
    style: string;
    background?: ReferenceImageAsset;
    spatialRules: string[];
    injectionNotes: string;
  };
  looseReferences: ReferenceImageAsset[];
  continuity: {
    incomingFrame?: ReferenceImageAsset;
    expectedTailFrame?: ReferenceImageAsset;
  };
  missingReferenceIds: ReferenceImageId[];
}

export function getActiveCostume(character: CharacterCard) {
  return character.costumeVariants.find((costume) => costume.id === character.activeCostumeId);
}

export function getCharacterReferenceIds(character: CharacterCard): ReferenceImageId[] {
  const baseRefs = [
    character.referenceImageIds.front,
    character.referenceImageIds.side,
    character.referenceImageIds.back,
    ...character.referenceImageIds.expressions,
    ...character.referenceImageIds.poses,
  ];
  const costumeRefs = getActiveCostume(character)?.referenceImageIds ?? [];

  return uniqueIds([...baseRefs, ...costumeRefs]);
}

export function buildGenerationReferencePackage(
  library: AssetLibrary,
  shot: StoryboardShot
): GenerationReferencePackage {
  const referencesById = new Map(library.referenceImages.map((reference) => [reference.id, reference]));
  const missingReferenceIds: ReferenceImageId[] = [];

  const pickReference = (id?: ReferenceImageId) => {
    if (!id) {
      return undefined;
    }

    const reference = referencesById.get(id);
    if (!reference) {
      missingReferenceIds.push(id);
    }

    return reference;
  };

  const characters = shot.characterIds
    .map((characterId) => library.characters.find((character) => character.id === characterId))
    .filter(isDefined)
    .map((character) => ({
      id: character.id,
      name: character.name,
      visualIdentity: character.visualIdentity,
      activeCostume: getActiveCostume(character),
      references: getCharacterReferenceIds(character).map(pickReference).filter(isDefined),
      injectionNotes: character.injectionNotes,
    }));

  const sceneCard = library.scenes.find((scene) => scene.id === shot.sceneId);
  const scene = sceneCard
    ? {
        id: sceneCard.id,
        name: sceneCard.name,
        location: sceneCard.location,
        mood: sceneCard.mood,
        lighting: sceneCard.lighting,
        style: sceneCard.style,
        background: pickReference(sceneCard.backgroundRefId),
        spatialRules: sceneCard.spatialRules,
        injectionNotes: sceneCard.injectionNotes,
      }
    : undefined;

  return {
    shot: {
      id: shot.id,
      index: shot.index,
      title: shot.title,
      prompt: shot.prompt,
      targetSeconds: shot.targetSeconds,
      modelPreference: shot.modelPreference,
    },
    characters,
    scene,
    looseReferences: shot.referenceImageIds.map(pickReference).filter(isDefined),
    continuity: {
      incomingFrame: pickReference(shot.incomingFrameRefId),
      expectedTailFrame: pickReference(shot.expectedTailFrameRefId),
    },
    missingReferenceIds: uniqueIds(missingReferenceIds),
  };
}

export function getAssetSummary(library: AssetLibrary) {
  return {
    characters: library.characters.length,
    scenes: library.scenes.length,
    referenceImages: library.referenceImages.length,
    storyboardShots: library.storyboardShots.length,
  };
}

export function serializeAssetLibrary(library: AssetLibrary) {
  return JSON.stringify(library, null, 2);
}

export function parseAssetLibrary(rawValue: string | null): AssetLibrary | null {
  if (!rawValue) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(rawValue);
    return isAssetLibrary(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isAssetLibrary(value: unknown): value is AssetLibrary {
  return (
    isRecord(value) &&
    value.schemaVersion === ASSET_LIBRARY_SCHEMA_VERSION &&
    typeof value.projectId === "string" &&
    typeof value.updatedAt === "string" &&
    Array.isArray(value.referenceImages) &&
    Array.isArray(value.characters) &&
    Array.isArray(value.scenes) &&
    Array.isArray(value.storyboardShots)
  );
}

function uniqueIds<T extends string>(items: T[]): T[] {
  return Array.from(new Set(items));
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
