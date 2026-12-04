"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { CAMERA_MOVE_LABELS, SHOT_SIZE_LABELS } from "@/lib/zhiying/script-storyboard";
import type { ImportedStoryboardShot } from "@/lib/zhiying/storyboard-import";

/** 导入分镜弹窗的实时解析预览表。 */
export function StoryboardImportPreviewTable({ shots }: { shots: readonly ImportedStoryboardShot[] }) {
  if (!shots.length) return null;
  const hasScenes = shots.some((shot) => Boolean(shot.sceneHeading));
  const totalSeconds = Math.round(shots.reduce((sum, shot) => sum + shot.durationSeconds, 0));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div className="flex items-center justify-between text-[11px] text-ink-muted">
        <span className="font-semibold text-ink">导入预览</span>
        <span className="tabular-nums text-ink-floor">总时长 {totalSeconds}s</span>
      </div>
      <ScrollArea className="max-h-52 rounded-lg border border-line-soft bg-surface-deep/60" data-import-preview>
        <table className="w-full border-collapse text-left text-[11px]">
          <thead className="sticky top-0 z-10 border-b border-line-soft bg-surface-node text-[10px] font-semibold text-ink-muted">
            <tr>
              <th className="w-10 px-2 py-1.5">#</th>
              {hasScenes ? <th className="w-24 px-2 py-1.5">场次</th> : null}
              <th className="w-24 px-2 py-1.5">景别 / 运镜</th>
              <th className="px-2 py-1.5">画面 / 提示词</th>
              <th className="w-28 px-2 py-1.5">台词</th>
              <th className="w-20 px-2 py-1.5">角色</th>
              <th className="w-12 px-2 py-1.5 text-right">时长</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {shots.map((shot, idx) => (
              <tr key={shot.id} className="hover:bg-surface-hover/40" data-import-preview-row={idx}>
                <td className="px-2 py-1.5 font-bold tabular-nums text-ink-muted">#{shot.number}</td>
                {hasScenes ? (
                  <td className="max-w-24 truncate px-2 py-1.5 text-ink-floor" title={shot.sceneHeading ?? ""}>
                    {shot.sceneHeading || "—"}
                  </td>
                ) : null}
                <td className="px-2 py-1.5 text-ink-soft">
                  {SHOT_SIZE_LABELS[shot.shotSize] ?? shot.shotSize} · {CAMERA_MOVE_LABELS[shot.cameraMove] ?? shot.cameraMove}
                </td>
                <td className="max-w-[240px] truncate px-2 py-1.5 text-ink" title={shot.promptOverride || shot.visual}>
                  {shot.visual}
                  {shot.promptOverride && shot.promptOverride !== shot.visual ? (
                    <span className="ml-1 rounded bg-surface-hover px-1 text-[9px] text-ink-muted">含提示词</span>
                  ) : null}
                </td>
                <td className="max-w-28 truncate px-2 py-1.5 text-ink-muted" title={shot.dialogue}>
                  {shot.dialogue || "—"}
                </td>
                <td className="max-w-20 truncate px-2 py-1.5 text-ink-muted" title={shot.castNames?.join("、") ?? ""}>
                  {shot.castNames?.length ? shot.castNames.join("、") : "—"}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-floor">{shot.durationSeconds}s</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </div>
  );
}
