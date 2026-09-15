import type { CharacterLibraryEntry } from "@/lib/zhiying/character-library-static";
import { CharacterLibraryArtwork } from "./character-library-artwork";

export function CharacterLibraryCard({ entry, selected, onSelect }: { entry: CharacterLibraryEntry; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      data-character-card
      aria-pressed={selected}
      aria-label={`选择角色 ${entry.name}`}
      onClick={onSelect}
      className={`w-[148px] shrink-0 overflow-hidden rounded-lg border bg-surface-node text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-info/60 ${selected ? "border-white shadow-[0_0_0_1px_rgba(255,255,255,0.45)]" : "border-line-soft hover:border-line-strong"}`}
    >
      <div className="aspect-[1.12/1]"><CharacterLibraryArtwork variant="half-body" reference={entry.halfBodyRef} label={entry.name} /></div>
      <div className="truncate px-2.5 py-2 text-[11px] font-semibold text-ink-soft">{entry.name}</div>
    </button>
  );
}
