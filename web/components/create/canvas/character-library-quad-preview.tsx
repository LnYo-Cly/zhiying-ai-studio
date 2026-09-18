import type { CharacterLibraryEntry } from "@/lib/zhiying/character-library-static";
import { CharacterLibraryArtwork, type CharacterArtworkVariant } from "./character-library-artwork";

const PREVIEW_PANELS: Array<{ key: keyof CharacterLibraryEntry["previewRefs"]; label: string; variant: CharacterArtworkVariant }> = [
  { key: "fullBody", label: "全身", variant: "full-body" },
  { key: "faceCloseup", label: "面部特写", variant: "face-closeup" },
  { key: "expressions", label: "表情 3×3", variant: "expressions" },
  { key: "multiView", label: "多视角", variant: "multi-view" },
];

export function CharacterLibraryQuadPreview({ entry }: { entry: CharacterLibraryEntry }) {
  return (
    <div className="grid grid-cols-2 gap-2.5" data-character-quad-preview>
      {PREVIEW_PANELS.map((panel) => {
        const reference = panel.key === "expressions"
          ? entry.previewRefs.expressions[0]!
          : entry.previewRefs[panel.key];
        return (
          <figure key={panel.key} className="overflow-hidden rounded-lg border border-line-soft bg-black/20" data-character-preview={panel.key}>
            <div className="aspect-[5/3]"><CharacterLibraryArtwork variant={panel.variant} reference={reference} label={`${entry.name} · ${panel.label}`} /></div>
            <figcaption className="border-t border-line-soft px-2 py-1.5 text-[10px] font-semibold text-ink-muted">{panel.label}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export { CharacterLibraryArtwork } from "./character-library-artwork";
