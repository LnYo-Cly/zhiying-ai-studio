import type { CharacterLibraryEntry } from "@/lib/zhiying/character-library-static";

export const CHARACTER_LIBRARY_APPLY_EVENT = "zhiying:canvas-apply-character";

export function dispatchCharacterLibraryApply(entry: CharacterLibraryEntry) {
  window.dispatchEvent(new CustomEvent<CharacterLibraryEntry>(CHARACTER_LIBRARY_APPLY_EVENT, { detail: entry }));
}

/** 添加菜单资源动作（§三.01）：上传走既有媒体上传事件；生成历史=素材库面板（GeneratedAssetRegistrar 落点）。 */
export function makeMenuResourceHandler(deps: { selectedNodeId: string | null; setBanner: (value: string) => void; setMenuOpen: (open: boolean) => void; setCanvasPanel: (panel: "assets" | "characters" | "history") => void }) {
  return (action: "upload" | "history") => {
    if (action === "upload") {
      window.dispatchEvent(new CustomEvent("zhiying:canvas-upload-media", { detail: { nodeId: deps.selectedNodeId ?? "", kind: "image" as const } }));
      deps.setMenuOpen(false);
      return;
    }
    deps.setBanner("生成历史已收录在素材库面板。");
    deps.setMenuOpen(false);
    deps.setCanvasPanel("assets");
  };
}
