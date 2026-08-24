"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, GripVertical, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { newSceneId, parseHeading } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

/**
 * 剧本 Tab：左大纲栏（拖拽重排 + 场状态点）+ 右场块流（场景头/正文/synopsis）。
 * 正文改动 → 该场 stale → 卡片黄条「重拆此场」；底部粘贴 + AI 拆镜入口。
 */

export function ScreenplayTab({
  content,
  onChange,
  onBreakdown,
  breakdownBusy,
}: {
  content: ScriptNodeContentV2;
  onChange: (next: ScriptNodeContentV2) => void;
  /** AI 拆镜（带预审）——ScreenplayTab 只负责收集全文并触发。 */
  onBreakdown: (source: string) => void;
  breakdownBusy: boolean;
}) {
  const [activeScene, setActiveScene] = useState<string | null>(content.scenes[0]?.id ?? null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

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

  const removeScene = useCallback((id: string) => {
    onChange({ ...content, scenes: content.scenes.filter((s) => s.id !== id) });
  }, [content, onChange]);

  const reorder = useCallback((from: number, to: number) => {
    if (from === to) return;
    const next = [...scenes];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange({ ...content, scenes: next });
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
        </div>
      </aside>

      {/* 场块流 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3" data-screenplay-blocks>
        {scenes.length === 0 ? (
          <div className="grid h-full place-items-center">
            <div className="flex max-w-sm flex-col items-center gap-3 text-center">
              <p className="text-sm font-bold text-ink">从剧本开始</p>
              <p className="text-xs leading-5 text-ink-muted">粘贴一段剧本或直接输入故事，AI 拆成场次与镜头（先预审再消耗积分）。也可以手动逐场添加。</p>
              <PasteBreakdown busy={breakdownBusy} onPaste={pasteAndBreakdown} onBreakdown={() => onBreakdown(fullText)} />
            </div>
          </div>
        ) : (
          <>
            {scenes.map((scene) => (
              <SceneBlock
                key={scene.id}
                scene={scene}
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

function SceneBlock({
  scene, collapsed, onToggle, onPatch, onBody, onRemove, onReshoot,
}: {
  scene: SceneSection;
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
        <span className="flex shrink-0 gap-1">
          {head.location ? <span className="rounded bg-sky-400/10 px-1.5 py-px text-[10px] text-sky-300">{head.location}</span> : null}
          {head.time ? <span className="rounded bg-violet-400/10 px-1.5 py-px text-[10px] text-violet-300">{head.time}</span> : null}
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

function PasteBreakdown({ busy, onPaste, onBreakdown, inline }: {
  busy: boolean;
  onPaste: (text: string) => void;
  onBreakdown: () => void;
  inline?: boolean;
}) {
  const [text, setText] = useState("");
  return (
    <div className={inline ? "flex min-w-0 flex-1 items-center gap-2" : "flex w-full flex-col gap-2"}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="粘贴剧本文本…"
        className={`min-w-0 rounded-lg bg-surface-input px-2.5 py-2 text-[12px] text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1 ${inline ? "h-8 flex-1 resize-none" : "h-20 w-full resize-y"}`}
        aria-label="剧本粘贴"
      />
      <Button
        type="button"
        size="sm"
        className="shrink-0 gap-1 text-xs"
        disabled={busy || (!text.trim())}
        onClick={() => { onPaste(text); setText(""); }}
      >
        {busy ? "AI 拆镜中…" : "AI 拆镜"}
      </Button>
      {!inline ? (
        <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={onBreakdown}>
          用当前场次拆镜
        </Button>
      ) : null}
    </div>
  );
}
