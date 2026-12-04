import { toast } from "@/components/ui/toast";
import { renumberShots } from "@/lib/zhiying/script-storyboard";
import type { ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";

/** 单次删镜 / 清场操作的可撤销快照记录。 */
export interface ShotUndoRecord {
  id: string;
  label: string;
  shotNumber?: number;
  sceneId: string;
  shotIndex?: number;
  deletedCount: number;
  deletedShot?: StoryboardShot;
  previousContent: ScriptNodeContentV2;
  createdAt: number;
}

let undoCounter = 0;
function nextUndoId(): string {
  undoCounter += 1;
  return `undo_${Date.now().toString(36)}_${undoCounter}`;
}

/** 计算删除单镜后的新内容与精确撤销记录（保留原镜头对象与原位置索引）。 */
export function createShotDeleteUndo(
  content: ScriptNodeContentV2,
  sceneId: string,
  shotId: string,
): { next: ScriptNodeContentV2; record: ShotUndoRecord } | null {
  const scene = content.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;
  const shotIndex = scene.shots.findIndex((sh) => sh.id === shotId);
  if (shotIndex < 0) return null;
  const deletedShot = scene.shots[shotIndex];
  const next: ScriptNodeContentV2 = {
    ...content,
    scenes: renumberShots(
      content.scenes.map((s) => (
        s.id === sceneId ? { ...s, shots: s.shots.filter((sh) => sh.id !== shotId) } : s
      )),
    ),
  };
  return {
    next,
    record: {
      id: nextUndoId(),
      label: `已删除镜头 #${deletedShot.number}`,
      shotNumber: deletedShot.number,
      sceneId,
      shotIndex,
      deletedCount: 1,
      deletedShot,
      previousContent: content,
      createdAt: Date.now(),
    },
  };
}

/** 计算清空整场镜头后的新内容与撤销快照。 */
export function createSceneClearUndo(
  content: ScriptNodeContentV2,
  sceneId: string,
): { next: ScriptNodeContentV2; record: ShotUndoRecord } | null {
  const scene = content.scenes.find((s) => s.id === sceneId);
  if (!scene || scene.shots.length === 0) return null;
  const deletedCount = scene.shots.length;
  const next: ScriptNodeContentV2 = {
    ...content,
    scenes: renumberShots(
      content.scenes.map((s) => (s.id === sceneId ? { ...s, shots: [], stale: undefined } : s)),
    ),
  };
  return {
    next,
    record: {
      id: nextUndoId(),
      label: `已清空本场 ${deletedCount} 个镜头`,
      sceneId,
      deletedCount,
      previousContent: content,
      createdAt: Date.now(),
    },
  };
}

/**
 * 撤销删镜恢复：
 * - 单镜删除且目标场次仍在、镜头未重复存在：精确插回原位并重编镜号（不丢失期间对其他镜头的编辑）；
 * - 整场清空或目标场次已变化：回退至删除前的完整快照 previousContent。
 */
export function restoreShotUndo(
  current: ScriptNodeContentV2,
  record: ShotUndoRecord,
): ScriptNodeContentV2 {
  if (record.deletedShot && record.shotIndex != null) {
    const targetScene = current.scenes.find((s) => s.id === record.sceneId);
    const alreadyExists = targetScene?.shots.some((sh) => sh.id === record.deletedShot!.id);
    if (targetScene && !alreadyExists) {
      const insertAt = Math.min(record.shotIndex, targetScene.shots.length);
      return {
        ...current,
        scenes: renumberShots(
          current.scenes.map((s) => {
            if (s.id !== record.sceneId) return s;
            const shots = [...s.shots];
            shots.splice(insertAt, 0, record.deletedShot!);
            return { ...s, shots };
          }),
        ),
      };
    }
  }
  return record.previousContent;
}

/**
 * G14 删除类操作的撤销：先 emit next，toast 带「撤销」8 秒内恢复 prev 快照。
 * ponytail: 撤销即整包恢复 prev，若期间有其他编辑会一并回退（8s 窗口内可接受）。
 */
export function emitWithUndo(
  title: string,
  prev: ScriptNodeContentV2,
  next: ScriptNodeContentV2,
  emit: (content: ScriptNodeContentV2) => void,
): void {
  emit(next);
  toast.add({
    title,
    timeout: 8000,
    actionProps: { children: "撤销", onClick: () => emit(prev) },
  });
}
