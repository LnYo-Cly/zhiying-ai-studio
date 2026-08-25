"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Download, FileUp, GripVertical, PenLine, Plus, Sparkles, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fountainToScenes, scenesToFountain } from "@/lib/zhiying/fountain";
import { newSceneId, parseHeading, renumberShots } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { PasteBreakdown } from "./screenplay-paste-breakdown";
import { SceneLocationChip } from "./scene-location-chip";
import { ScriptExpand } from "./script-expand";
import { SAMPLE_SCREENPLAY } from "./script-sample";
import { emitWithUndo } from "./script-undo";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * 剧本 Tab：左大纲栏（拖拽重排 + 场状态点）+ 右场块流（场景头/正文/synopsis）。
 * 空态三入口卡片（写剧本/AI 扩写/示例）；正文改动 → 该场 stale → 卡片黄条「重拆此场」。
 */

export function ScreenplayTab({
  content,
  onChange,
  onBreakdown,
  breakdownBusy,
  title,
  locationOptions,
  characterNames,
}: {
  content: ScriptNodeContentV2;
  onChange: (next: ScriptNodeContentV2) => void;
  /** AI 拆镜（带预审）——ScreenplayTab 只负责收集全文并触发。 */
  onBreakdown: (source: string) => void;
  breakdownBusy: boolean;
  /** 导出文件名来源（项目名或脚本节点标题）；未传时回落首场 heading。 */
  title?: string;
  /** 地点引用候选（画布 image/scene 节点）。 */
  locationOptions?: ReferenceOption[];
  /** Fountain 对白 cue：character/image 节点 id → 标题。 */
  characterNames?: Record<string, string>;
}) {
  const [activeScene, setActiveScene] = useState<string | null>(content.scenes[0]?.id ?? null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [sample, setSample] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const pasteInputRef = useRef<HTMLTextAreaElement>(null);

  const flashNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  }, []);

  const scenes = content.scenes;

  const patchScene = useCallback((id: string, patch: Partial<SceneSection> & { stale?: boolean }) => {
    onChange({
      ...content,
      scenes: content.scenes.map((s) => s.id === id ? { ...s, ...patch } : s),
    });
  }, [content, onChange]);

  const patchBody = useCallback((id: string, body: string) => {
    const scene = scenes.find((s) => s.id === id);
    if (!scene || scene.body === body) return;
    // 正文变化 → 该场已生成镜头过期（仅在有 shots 时标记）
    patchScene(id, { body, stale: scene.shots.length > 0 ? true : scene.stale });
  }, [scenes, patchScene]);

  const addScene = useCallback(() => {
    const scene: SceneSection = { id: newSceneId(), heading: "新场次", synopsis: "", body: "", characterRefs: [], shots: [] };
    onChange({ ...content, scenes: [...content.scenes, scene] });
    setActiveScene(scene.id);
  }, [content, onChange]);

  /** G14 删除场次带撤销：toast 8s 内可恢复整场（含镜头）。 */
  const removeScene = useCallback((id: string) => {
    const scene = scenes.find((s) => s.id === id);
    emitWithUndo(`已删除场次「${scene?.heading ?? ""}」`, content, { ...content, scenes: content.scenes.filter((s) => s.id !== id) }, onChange);
  }, [scenes, content, onChange]);

  /** 导入：.fountain/.txt → 追加为新场次（不覆盖现有场），4 秒 notice 反馈。 */
  const importFountain = useCallback((file: File | undefined) => {
    if (!file) return;
    void file.text().then((text) => {
      const added = fountainToScenes(text);
      if (added.length) onChange({ ...content, scenes: [...content.scenes, ...added] });
      setNotice(added.length ? `已导入 ${added.length} 场` : "未识别到场景");
      window.setTimeout(() => setNotice(null), 4000);
    });
  }, [content, onChange]);

  /** 导出：scenes → Fountain 文本下载（写法参照工作流 JSON 导出）。 */
  const exportFountain = useCallback(() => {
    const url = URL.createObjectURL(new Blob([scenesToFountain(content, characterNames)], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(title?.trim() || content.scenes[0]?.heading || "剧本").replace(/[\\/:*?"<>|]/gu, "-").slice(0, 40) || "剧本"}.fountain`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [content, title, characterNames]);

  const reorder = useCallback((from: number, to: number) => {
    if (from === to) return;
    const next = [...scenes];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    // 场序变化 → 全局镜号按新顺序重编（1..N 连续）
    onChange({ ...content, scenes: renumberShots(next) });
  }, [scenes, content, onChange]);

  const fullText = useMemo(() =>
    scenes.map((s) => `${s.heading}\n${s.body}`).join("\n\n").trim(), [scenes]);

  const pasteAndBreakdown = useCallback((text: string) => {
    // 粘贴的整段剧本直接交 AI 拆（场块会被返回结果替换）
    onBreakdown(text.trim() || fullText);
  }, [onBreakdown, fullText]);

  return (
    <div className="flex size-full min-h-0 gap-0">
      {/* 大纲栏 */}
      <aside className="flex w-40 shrink-0 flex-col border-r border-line-soft bg-surface-deep/40" data-screenplay-outline>
        <div className="flex items-center justify-between px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-ink-floor">
          场序 <span>{scenes.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1">
          {scenes.map((scene, i) => {
            const head = parseHeading(scene.heading);
            const statusDot = scene.stale ? "bg-amber-400"
              : scene.shots.some((s) => s.firstFrameNodeId) ? "bg-emerald-400"
              : scene.shots.length ? "bg-sky-400/60" : "bg-line-strong";
            return (
              <div
                key={scene.id}
                draggable
                onDragStart={() => setDragIndex(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (dragIndex != null) reorder(dragIndex, i); setDragIndex(null); }}
                className={`group mb-0.5 flex cursor-grab items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] transition-colors ${activeScene === scene.id ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover/50"}`}
                onClick={() => setActiveScene(scene.id)}
              >
                <GripVertical className="size-3 shrink-0 text-ink-floor opacity-0 group-hover:opacity-100" aria-hidden />
                <span className={`size-1.5 shrink-0 rounded-full ${statusDot}`} title={scene.stale ? "已过期，需重拆" : undefined} />
                <span className="min-w-0 flex-1 truncate">{head.location || scene.heading}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-ink-floor">{scene.shots.length || ""}</span>
              </div>
            );
          })}
        </div>
        <div className="p-1">
          <Button type="button" variant="ghost" size="sm" className="w-full justify-start gap-1 text-[11px] text-ink-muted" onClick={addScene}>
            <Plus className="size-3" /> 新增场次
          </Button>
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="sm" className="flex-1 justify-start gap-1 text-[11px] text-ink-muted" onClick={() => importInputRef.current?.click()}>
              <FileUp className="size-3" /> 导入剧本
            </Button>
            <Button type="button" variant="ghost" size="sm" className="gap-1 px-2 text-[11px] text-ink-muted" onClick={exportFountain} aria-label="导出 Fountain">
              <Download className="size-3" />
            </Button>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept=".fountain,.txt,text/plain"
            className="hidden"
            aria-label="导入 Fountain 文件"
            onChange={(e) => {
              importFountain(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {notice ? <p className="px-2 pt-1 text-[10px] text-emerald-300" role="status">{notice}</p> : null}
        </div>
      </aside>

      {/* 场块流 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3" data-screenplay-blocks>
        {scenes.length === 0 ? (
          <div className="grid h-full place-items-center overflow-y-auto p-4" data-screenplay-empty>
            <div className="w-full max-w-3xl">
              <p className="mb-3 text-center text-sm font-bold text-ink">三种方式开始你的短剧</p>
              <div className="grid gap-2.5 md:grid-cols-3">
                <EmptyEntryCard icon={PenLine} tone="text-sky-300" title="写剧本" subtitle="粘贴一段剧本，或直接写下第一场">
                  <Button type="button" size="sm" className="w-full gap-1 text-xs" data-empty-entry="write" onClick={() => pasteInputRef.current?.focus()}>开始写作</Button>
                </EmptyEntryCard>
                <EmptyEntryCard icon={Sparkles} tone="text-violet-300" title="AI 扩写" subtitle="一句话梗概扩写成完整剧本">
                  <ScriptExpand primary onAppend={(added) => onChange({ ...content, scenes: [...content.scenes, ...added] })} onNotice={flashNotice} />
                </EmptyEntryCard>
                <EmptyEntryCard icon={BookOpen} tone="text-emerald-300" title="试一试示例" subtitle="示例短剧跑通拆镜到成片全流程">
                  <Button type="button" size="sm" className="w-full gap-1 text-xs" data-empty-entry="sample" onClick={() => { setSample(SAMPLE_SCREENPLAY); pasteInputRef.current?.focus(); }}>填入示例</Button>
                </EmptyEntryCard>
              </div>
              <div className="mx-auto mt-3 max-w-md">
                <PasteBreakdown busy={breakdownBusy} onPaste={pasteAndBreakdown} onBreakdown={() => onBreakdown(fullText)} preset={sample} onPresetApplied={() => setSample("")} inputRef={pasteInputRef} />
              </div>
            </div>
          </div>
        ) : (
          <>
            {scenes.map((scene) => (
              <SceneBlock
                key={scene.id}
                scene={scene}
                locationOptions={locationOptions ?? []}
                collapsed={collapsed.has(scene.id)}
                onToggle={() => setCollapsed((c) => {
                  const n = new Set(c);
                  if (n.has(scene.id)) { n.delete(scene.id); } else { n.add(scene.id); }
                  return n;
                })}
                onPatch={patchScene}
                onBody={patchBody}
                onRemove={() => removeScene(scene.id)}
                onReshoot={() => onBreakdown(`${scene.heading}\n${scene.body}`)}
              />
            ))}
            <div className="sticky bottom-0 flex items-center gap-2 border-t border-line-soft bg-surface-panel/95 py-2.5 backdrop-blur">
              <PasteBreakdown inline busy={breakdownBusy} onPaste={pasteAndBreakdown} onBreakdown={() => onBreakdown(fullText)} />
              <ScriptExpand onAppend={(added) => onChange({ ...content, scenes: [...content.scenes, ...added] })} onNotice={flashNotice} />
              <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs" onClick={addScene}>
                <Plus className="size-3" /> 手动加场
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** 空态入口卡片（LibTV 三步向导的引导感）：icon+标题+副文案+主按钮，hover 抬升/active 描边。 */
function EmptyEntryCard({ icon: Icon, tone, title, subtitle, children }: {
  icon: LucideIcon;
  tone: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-line-soft bg-surface-node p-3 transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop active:border-sky-400/50" data-empty-card={title}>
      <Icon className={`mb-2 size-4 ${tone}`} aria-hidden />
      <p className="text-[13px] font-bold text-ink">{title}</p>
      <p className="mb-2.5 mt-0.5 text-[11px] leading-4 text-ink-muted">{subtitle}</p>
      <div className="mt-auto">{children}</div>
    </div>
  );
}

function SceneBlock({
  scene, locationOptions, collapsed, onToggle, onPatch, onBody, onRemove, onReshoot,
}: {
  scene: SceneSection;
  locationOptions: ReferenceOption[];
  collapsed: boolean;
  onToggle: () => void;
  onPatch: (id: string, patch: Partial<SceneSection>) => void;
  onBody: (id: string, body: string) => void;
  onRemove: () => void;
  onReshoot: () => void;
}) {
  const head = parseHeading(scene.heading);
  return (
    <section className="mb-2.5 overflow-hidden rounded-xl border border-line-soft bg-surface-node/60" data-scene-block={scene.id}>
      {/* 场景头 */}
      <div className="flex items-center gap-1.5 px-2.5 py-2">
        <button type="button" onClick={onToggle} className="grid size-5 place-items-center rounded text-ink-muted hover:bg-surface-hover" aria-label={collapsed ? "展开" : "折叠"}>
          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>
        <input
          value={scene.heading}
          onChange={(e) => onPatch(scene.id, { heading: e.target.value })}
          className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-[13px] font-bold text-ink outline-none hover:bg-surface-hover/50 focus:bg-surface-hover"
          aria-label="场景头"
          placeholder="INT. 地点 - 时间"
        />
        <span className="flex shrink-0 items-center gap-1">
          {head.location ? <span className="rounded bg-sky-400/10 px-1.5 py-px text-[10px] text-sky-300">{head.location}</span> : null}
          {head.time ? <span className="rounded bg-violet-400/10 px-1.5 py-px text-[10px] text-violet-300">{head.time}</span> : null}
          <SceneLocationChip value={scene.locationRef} options={locationOptions} asReference={scene.locationRefAsReference} onPatch={(locationRef) => onPatch(scene.id, { locationRef })} onPatchReference={(asReference) => onPatch(scene.id, { locationRefAsReference: asReference })} />
          <button type="button" className="grid size-6 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={onRemove} aria-label="删除场次">
            <Trash2 className="size-3" />
          </button>
        </span>
      </div>
      {/* 过期条 */}
      {scene.stale ? (
        <div className="flex items-center justify-between gap-2 border-y border-amber-400/25 bg-amber-400/10 px-3 py-1.5" role="status">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
            <TriangleAlert className="size-3" /> 正文已修改，{scene.shots.length} 个镜头待重拆
          </span>
          <Button type="button" size="sm" variant="outline" className="h-6 border-amber-400/40 px-2 text-[11px] text-amber-200 hover:bg-amber-400/15" onClick={onReshoot}>
            重拆此场
          </Button>
        </div>
      ) : null}
      {!collapsed ? (
        <div className="space-y-2 px-3 pb-3">
          <textarea
            value={scene.body}
            onChange={(e) => onBody(scene.id, e.target.value)}
            className="min-h-20 w-full resize-y rounded-lg bg-surface-input px-2.5 py-2 text-[13px] leading-6 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            placeholder="本场正文：动作、对白、氛围…（自由文本）"
            aria-label={`${scene.heading} 正文`}
          />
          <input
            value={scene.synopsis}
            onChange={(e) => onPatch(scene.id, { synopsis: e.target.value })}
            className="w-full rounded-lg bg-transparent px-1 py-1 text-[12px] text-ink-muted outline-none hover:bg-surface-hover/40 focus:bg-surface-hover/60"
            placeholder="一句话概要（拆镜依据，AI 回填可改）"
            aria-label={`${scene.heading} 概要`}
          />
        </div>
      ) : null}
    </section>
  );
}
