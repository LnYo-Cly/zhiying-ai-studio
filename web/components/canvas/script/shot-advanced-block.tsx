"use client";

import type { StoryboardShot } from "@/lib/zhiying/workflow-types";
import { CAMERA_ANGLE_LABELS, FOCAL_LENGTH_OPTIONS } from "@/lib/zhiying/script-storyboard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShotPromptBlock } from "./shot-prompt-block";

/**
 * T1 展开区（高级折叠重组）：焦距/机位/SFX/衔接 + 光线/表演，两列网格紧凑化；
 * 提示词块整宽置顶。首尾帧串联按「承接上镜」在生成时自动生效。
 */
export function ShotAdvancedBlock({ shot, previewPrompt, onPatch, projectId, sceneHeading, styleContext }: {
  shot: StoryboardShot;
  /** panel 组装的真实完整 prompt；缺省本地近似组装（含场景头/参考点名）。 */
  previewPrompt?: string;
  onPatch: (patch: Partial<StoryboardShot>) => void;
  /** AI 润色入参（缺 projectId 时按钮隐藏）。 */
  projectId?: string;
  sceneHeading?: string;
  styleContext?: string;
}) {
  const selectCls = "h-7 gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[11px] text-ink outline-none ring-line-strong focus:ring-1 [&_svg]:size-3";
  const labelCls = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";
  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg bg-surface-deep/60 p-2" data-shot-advanced>
      <ShotPromptBlock shot={shot} previewPrompt={previewPrompt} onPatch={onPatch} projectId={projectId} sceneHeading={sceneHeading} styleContext={styleContext} />
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        <label className={labelCls}>
          焦距
          <Select
            value={shot.focalLength != null ? String(shot.focalLength) : "none"}
            onValueChange={(v) => onPatch({ focalLength: !v || v === "none" ? undefined : Number(v) })}
          >
            <SelectTrigger className={selectCls} aria-label={`镜头 ${shot.number} 焦距`}><SelectValue>{(v: string | null) => (v && v !== "none" ? `${v}mm` : "不设")}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">不设</SelectItem>
              {FOCAL_LENGTH_OPTIONS.map((mm) => <SelectItem key={mm} value={String(mm)}>{mm}mm</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className={labelCls}>
          机位
          <Select
            value={shot.cameraAngle}
            onValueChange={(v) => onPatch({ cameraAngle: v as StoryboardShot["cameraAngle"] })}
          >
            <SelectTrigger className={selectCls} aria-label={`镜头 ${shot.number} 机位`}><SelectValue>{(v: string | null) => (v && CAMERA_ANGLE_LABELS[v]) || "机位"}</SelectValue></SelectTrigger>
            <SelectContent>
              {Object.entries(CAMERA_ANGLE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className={labelCls}>
          音效
          <input
            value={shot.sfx}
            onChange={(e) => onPatch({ sfx: e.target.value })}
            className={`${selectCls} w-24`}
            placeholder="可空"
            aria-label={`镜头 ${shot.number} 音效`}
          />
        </label>
        <label className={labelCls}>
          与上一镜衔接
          <Select value={shot.continuityFromPrev ?? "cut"} onValueChange={(v) => onPatch({ continuityFromPrev: v as StoryboardShot["continuityFromPrev"] })}>
            <SelectTrigger className={selectCls}><SelectValue>{(v: string | null) => ({ cut: "硬切", dissolve: "叠化", "match-cut": "承接上镜" } as Record<string, string>)[v ?? ""] ?? "衔接"}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="cut">硬切</SelectItem>
              <SelectItem value="dissolve">叠化</SelectItem>
              <SelectItem value="match-cut">承接上镜</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="col-span-2 block text-[11px] text-ink-muted">
          光线氛围（并入提示词「光线：…」）
          <textarea
            value={shot.lighting ?? ""}
            onChange={(e) => onPatch({ lighting: e.target.value })}
            rows={1}
            className="mt-0.5 w-full resize-y rounded bg-surface-input px-2 py-1 text-[11px] leading-4 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            placeholder="如：侧逆光，霓虹反光"
            aria-label={`镜头 ${shot.number} 光线氛围`}
          />
        </label>
        <label className="col-span-2 block text-[11px] text-ink-muted">
          表演/情绪（并入提示词「表演：…」，空镜可空）
          <textarea
            value={shot.performance ?? ""}
            onChange={(e) => onPatch({ performance: e.target.value })}
            rows={1}
            className="mt-0.5 w-full resize-y rounded bg-surface-input px-2 py-1 text-[11px] leading-4 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            placeholder="如：压抑克制，手指颤抖"
            aria-label={`镜头 ${shot.number} 表演情绪`}
          />
        </label>
      </div>
      <p className="text-[10px] leading-4 text-ink-floor">首尾帧串联（用上一镜视频尾帧收尾）在视频「首尾帧」模式按「承接上镜」自动生效。</p>
    </div>
  );
}
