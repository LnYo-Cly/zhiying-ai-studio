"use client";

import { useCallback } from "react";
import { renumberShots } from "@/lib/zhiying/script-storyboard";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

/** 成片轨道重排回调组（从 script-panel 抽出控规模）：场内镜序/场块整体/时长。 */
export function useFilmReorders(content: ScriptNodeContentV2, emit: (next: ScriptNodeContentV2) => void, patchShot: (sceneId: string, shotId: string, patch: Partial<ScriptNodeContentV2["scenes"][number]["shots"][number]>) => void) {
  const onReorderShots = useCallback((sceneId: string, fromIdx: number, toIdx: number) => {
    emit({ ...content, scenes: renumberShots(content.scenes.map((sc) => {
      if (sc.id !== sceneId) return sc;
      const next = [...sc.shots];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...sc, shots: next };
    })) });
  }, [content, emit]);
  const onReorderScenes = useCallback((fromId: string, toId: string) => {
    const from = content.scenes.find((sc) => sc.id === fromId);
    const toIdx = content.scenes.findIndex((sc) => sc.id === toId);
    if (!from || toIdx < 0) return;
    const rest = content.scenes.filter((sc) => sc.id !== fromId);
    emit({ ...content, scenes: renumberShots([...rest.slice(0, toIdx), from, ...rest.slice(toIdx)]) });
  }, [content, emit]);
  const onPatchDuration = useCallback((shotNumber: number, seconds: number) => {
    for (const sc of content.scenes) {
      const sh = sc.shots.find((x) => x.number === shotNumber);
      if (sh) { patchShot(sc.id, sh.id, { durationSeconds: seconds }); return; }
    }
  }, [content, patchShot]);
  /** 转场回写（cut/dissolve；match-cut 只读由 FilmTab 处理）。 */
  const onPatchTransition = useCallback((shotNumber: number, transition: "cut" | "dissolve") => {
    for (const sc of content.scenes) {
      const sh = sc.shots.find((x) => x.number === shotNumber);
      if (sh) { patchShot(sc.id, sh.id, { continuityFromPrev: transition }); return; }
    }
  }, [content, patchShot]);
  return { onReorderShots, onReorderScenes, onPatchDuration, onPatchTransition };
}
