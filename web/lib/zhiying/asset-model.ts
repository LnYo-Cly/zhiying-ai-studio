export const ASSET_LIBRARY_SCHEMA_VERSION = 1 as const;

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
