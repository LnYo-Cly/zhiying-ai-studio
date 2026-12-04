"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { AlertTriangle, CircleHelp, Download, Maximize2, PanelRight, Redo2, Scissors, ScrollText, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTimecode } from "../film-tab";
import { PreviewPlayer, type PreviewControls } from "./preview-player";
import { TimelineCanvas } from "./timeline-canvas";
import { TimelineInspector } from "./timeline-inspector";
import { TimelineSwitcher, type TimelineListItem } from "./timeline-switcher";
import { TimelineBgmPicker } from "./timeline-bgm-picker";
import { TimelineTranscriptOverlay, transcriptAssetIdOf } from "./timeline-transcript-overlay";
import { computeFitZoom, timelineDuration, type TimelineProject, type TimelineSelection } from "./timeline-model";
import {
  EMPTY_TIMELINE_HISTORY, pushTimelineHistory, redoTimeline, removeClips, setBgmClip, splitClipsAt, undoTimeline,
  type TimelineHistory,
} from "./timeline-ops";
import { ENTITLEMENT_TRANSCRIPTION } from "@/lib/zhiying/entitlements";
import { useEntitlements } from "@/hooks/use-entitlements";

export type { TimelineProject, TimelineSelection } from "./timeline-model";
export type { TimelineBgmOption } from "./timeline-bgm-picker";
import type { TimelineBgmOption } from "./timeline-bgm-picker";

/** 同一 tag 的连续 commit（滑杆拖动/输入连打）在该窗口内合并为一步历史。 */
const HISTORY_COALESCE_MS = 1200;
const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable=true], [role=slider]";

/**
 * 剪辑编辑器 v2 受控外壳：project 由外层工作区持有（smart-clip 节点 content 持久化），
 * 本组件管会话态（选择/缩放/轨高/播放头/编辑历史栈）+ 工具条 + 快捷键。
 * - 编辑历史按时间线 id 分账；undo/redo 经 onProjectChange({snapshot:false}) 只写内容不压画布快照。
 * - 播放头由预览 rAF 经 playheadTRef/直写 transform 驱动，React 不逐帧渲染。
 * - 导出无实链时按钮禁用并给原因（exportDisabledReason），不做假按钮。
 */
export function TimelineEditor({ project, timelines, activeTimelineId, storyboardStale, readOnly, active, bgmOptions, exportDisabledReason, nodeTitle, playheadTRef: playheadTProp, onProjectChange, onSelectTimeline, onCreateTimeline, onRenameTimeline, onDeleteTimeline, onSyncStoryboard, onLocateNode, onRegenerateClip, onExport, onDropAsset }: {
  project: TimelineProject;
  /** 全部成片时间线（smart-clip 节点） */
  timelines: TimelineListItem[];
  activeTimelineId?: string;
  /** 外部持有播放头时间 ref（资产双击投递「追加到播放头后」要读它）；缺省内部自管 */
  playheadTRef?: MutableRefObject<number>;
  /** 故事板结构已偏离初始化指纹（等待用户手动同步） */
  storyboardStale?: boolean;
  readOnly?: boolean;
  /** 剪辑页签可见（快捷键门禁：隐藏页签不抢键） */
  active?: boolean;
  bgmOptions?: TimelineBgmOption[];
  /** 有值 = 导出不可用 + 原因（无实链时禁用按钮） */
  exportDisabledReason?: string;
  nodeTitle?: (nodeId: string) => string | undefined;
  onProjectChange: (next: TimelineProject, meta?: { snapshot?: boolean }) => void;
  onSelectTimeline: (id: string) => void;
  onCreateTimeline?: () => void;
  onRenameTimeline?: (id: string, title: string) => void;
  onDeleteTimeline?: (id: string) => void;
  onSyncStoryboard?: () => void;
  onLocateNode?: (nodeId: string) => void;
  /** G6 定点重拍：来源节点参数整段重生成，完成后原位替换 clip 媒体 */
  onRegenerateClip?: (clipId: string) => void;
  onExport?: () => void;
  onDropAsset?: (assetId: string, at: { trackId: string; start: number }) => void;
}) {
  const [selection, setSelection] = useState<TimelineSelection>(null);
  // ChatCut 语法：检查器是按需浮层——有选中自动出现；无选中时经工具条「详情」钮开合。
  const [inspectorPinned, setInspectorPinned] = useState(false);
  const inspectorVisible = Boolean(selection?.ids?.length) || inspectorPinned;
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const transcriptAssetId = transcriptAssetIdOf(project, selection);
  // entitlements-v1：transcription_enabled=false → 入口禁用带说明；未解析不封锁。
  const ent = useEntitlements();
  const transcriptDenied = ent.resolved && !ent.enabled(ENTITLEMENT_TRANSCRIPTION);
  const [zoom, setZoom] = useState(60);
  const [seek, setSeek] = useState({ t: 0, nonce: 0 });
  const [trackHeights, setTrackHeights] = useState<Record<string, number>>({});
  const [histories, setHistories] = useState<Map<string, TimelineHistory>>(new Map());
  const playheadRef = useRef<HTMLDivElement>(null);
  const internalPlayheadTRef = useRef(0);
  const playheadTRef = playheadTProp ?? internalPlayheadTRef;
  const previewControlsRef = useRef<PreviewControls | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const historiesRef = useRef(histories);
  historiesRef.current = histories;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const lastTagRef = useRef<{ tag: string; at: number } | null>(null);

  const timelineKey = activeTimelineId ?? "_";
  const history = histories.get(timelineKey) ?? EMPTY_TIMELINE_HISTORY;
  const duration = timelineDuration(project);
  const bgmClip = project.tracks.flatMap((track) => track.clips).find((clip) => clip.role === "bgm");
  const bgmLabel = bgmClip ? bgmOptions?.find((option) => option.assetId === bgmClip.assetId)?.label ?? bgmClip.title : undefined;

  // keep-alive 隐藏时暂停播放（不卸载会话态，返回时原样恢复）。
  useEffect(() => {
    if (active === false && previewControlsRef.current?.playing()) previewControlsRef.current.toggle();
  }, [active]);

  const movePlayhead = useCallback((t: number) => {
    playheadTRef.current = t;
    playheadRef.current?.style.setProperty("transform", `translateX(${(t * zoom).toFixed(1)}px)`);
  }, [zoom]);
  // 缩放变化后按新 px/s 重摆播放头线（transform 是直写样式，不走 React 渲染）。
  useEffect(() => { movePlayhead(playheadTRef.current); }, [movePlayhead, playheadTRef]);
  const handleSeek = useCallback((t: number) => setSeek((prev) => ({ t, nonce: prev.nonce + 1 })), []);

  /** 编辑提交通道：历史记账（tag 合并）→ 受控上抛（首个不合并的提交才压画布快照）。 */
  const commit = useCallback((mutate: (project: TimelineProject) => TimelineProject, tag?: string) => {
    const next = mutate(projectRef.current);
    if (next === projectRef.current) return;
    const coalesce = Boolean(tag && lastTagRef.current?.tag === tag && Date.now() - lastTagRef.current.at < HISTORY_COALESCE_MS);
    setHistories((prev) => {
      const cur = prev.get(timelineKey) ?? EMPTY_TIMELINE_HISTORY;
      const pushed = coalesce ? cur : pushTimelineHistory(cur, projectRef.current);
      return new Map(prev).set(timelineKey, pushed);
    });
    lastTagRef.current = tag ? { tag, at: Date.now() } : null;
    onProjectChange(next, { snapshot: !coalesce });
  }, [onProjectChange, timelineKey]);

  const undo = useCallback(() => {
    const res = undoTimeline(historiesRef.current.get(timelineKey) ?? EMPTY_TIMELINE_HISTORY, projectRef.current);
    if (!res) return;
    lastTagRef.current = null;
    setHistories((prev) => new Map(prev).set(timelineKey, res.history));
    setSelection(null);
    onProjectChange(res.project, { snapshot: false });
  }, [onProjectChange, timelineKey]);

  const redo = useCallback(() => {
    const res = redoTimeline(historiesRef.current.get(timelineKey) ?? EMPTY_TIMELINE_HISTORY, projectRef.current);
    if (!res) return;
    lastTagRef.current = null;
    setHistories((prev) => new Map(prev).set(timelineKey, res.history));
    setSelection(null);
    onProjectChange(res.project, { snapshot: false });
  }, [onProjectChange, timelineKey]);

  // 快捷键：剪辑页签可见时生效；编辑类（Delete/Split/undo）在 readOnly 下不注册。
  // 输入控件内一律放行；workflow 视图全局 Ctrl+Z 仍走画布快照栈（互不干扰）。
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest(EDITABLE_SELECTOR)) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (readOnly) return;
        if (key === "z" && !e.shiftKey) { undo(); e.preventDefault(); return; }
        if (key === "y" || (key === "z" && e.shiftKey)) { redo(); e.preventDefault(); return; }
        return;
      }
      if (key === " ") {
        previewControlsRef.current?.toggle();
        e.preventDefault();
        return;
      }
      if (key === "arrowleft" || key === "arrowright") {
        previewControlsRef.current?.step(key === "arrowleft" ? -1 / 30 : 1 / 30);
        e.preventDefault();
        return;
      }
      if (readOnly) return;
      if (key === "delete" || key === "backspace") {
        const ids = selectionRef.current?.ids;
        if (!ids?.length) return;
        commit((p) => removeClips(p, ids));
        setSelection(null);
        e.preventDefault();
        return;
      }
      if (key === "s" && !e.altKey) {
        const ids = selectionRef.current?.ids;
        commit((p) => splitClipsAt(p, playheadTRef.current, ids?.length ? new Set(ids) : undefined));
        e.preventDefault();
        return;
      }
      if (key === "f" && !e.altKey) { setZoom(computeFitZoom(timelineDuration(projectRef.current), typeof window !== "undefined" ? window.innerWidth : 1000)); e.preventDefault(); return; }
      if (key === "j") { previewControlsRef.current?.step(-1); e.preventDefault(); return; }
      if (key === "k") { previewControlsRef.current?.toggle(); e.preventDefault(); return; }
      if (key === "l") { previewControlsRef.current?.step(1); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, readOnly, commit, undo, redo]);

  const chooseBgm = (option?: TimelineBgmOption) => {
    // 新 BGM clip id 在 op 内生成，这里不预选；保持/清空选中即可
    commit((p) => setBgmClip(p, option?.assetId ? { assetId: option.assetId, srcUrl: option.srcUrl ?? "", title: option.label, volume: bgmClip?.volume ?? 0.6 } : undefined));
  };

  const splitAtPlayhead = () => {
    const ids = selectionRef.current?.ids;
    commit((p) => splitClipsAt(p, playheadTRef.current, ids?.length ? new Set(ids) : undefined));
  };

  return (
    <div className="flex size-full min-h-0 flex-col" data-timeline-editor>
      {/* 工具条：时间线切换 + 时长/画幅 + 撤销重做/切分 + 故事板同步 + BGM + 导出 */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line-soft px-2 py-1.5 pe-[var(--agent-overlay-w,0px)]" data-timeline-toolbar>
        <TimelineSwitcher
          timelines={timelines}
          activeId={activeTimelineId}
          readOnly={readOnly}
          onSelect={onSelectTimeline}
          onCreate={onCreateTimeline}
          onRename={onRenameTimeline}
          onDelete={onDeleteTimeline}
        />
        <Badge variant="outline" className="tabular-nums text-[10px] text-ink-muted" data-timeline-duration={formatTimecode(duration)}>{formatTimecode(duration)}</Badge>
        <Badge variant="outline" className="text-[10px] text-ink-muted" data-timeline-ratio={project.aspectRatio}>{project.aspectRatio}</Badge>
        {readOnly ? <Badge variant="outline" className="text-[10px] text-accent-warning">只读</Badge> : null}
        <Button type="button" size="sm" variant="ghost" className="size-7 p-0" disabled={readOnly || !history.past.length} onClick={undo} aria-label="撤销" title="撤销（Ctrl+Z）">
          <Undo2 className="size-3.5" />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="size-7 p-0" disabled={readOnly || !history.future.length} onClick={redo} aria-label="重做" title="重做（Ctrl+Y）">
          <Redo2 className="size-3.5" />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="size-7 p-0" disabled={readOnly} onClick={splitAtPlayhead} aria-label="在播放头切分" title="在播放头处切分（S）">
          <Scissors className="size-3.5" />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="size-7 p-0" disabled={duration <= 0} onClick={() => setZoom(computeFitZoom(duration, typeof window !== "undefined" ? window.innerWidth : 1000))} aria-label="适配全片" title="一键缩放适配全片时长（F）" data-timeline-fit-zoom>
          <Maximize2 className="size-3.5" />
        </Button>
        <div className="min-w-0 flex-1" />
        {storyboardStale ? (
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-accent-warning/40 text-[11px] text-accent-warning" onClick={onSyncStoryboard} data-timeline-stale>
            <AlertTriangle className="size-3" /> 故事板已更新 · 点此同步
          </Button>
        ) : null}
        <TimelineBgmPicker bgmClip={bgmClip} bgmLabel={bgmLabel} bgmOptions={bgmOptions} readOnly={readOnly} onChoose={chooseBgm} />
        <Button
          type="button" size="sm" variant="ghost" className="size-7 p-0"
          aria-label="转写面板" aria-pressed={transcriptOpen} data-timeline-transcript-toggle
          disabled={!transcriptAssetId || transcriptDenied}
          onClick={() => setTranscriptOpen((v) => !v)}
          title={transcriptDenied
            ? "转写面板（当前套餐未开放语音转写，升级套餐后可用）"
            : transcriptAssetId ? "转写面板（语音转文字，点段定位播放头）" : "转写面板（时间线暂无可转写的视/音频片段）"}
        >
          <ScrollText className="size-3.5" />
        </Button>
        <Button
          type="button" size="sm" className="h-7 gap-1 text-xs"
          disabled={!onExport || Boolean(exportDisabledReason) || duration <= 0}
          title={exportDisabledReason}
          onClick={onExport}
          data-timeline-export
        >
          <Download className="size-3" /> 导出成片
        </Button>
        <Button
          type="button" size="sm" variant="ghost" className="size-7 p-0"
          aria-label="详情面板" aria-pressed={inspectorVisible} data-timeline-inspector-toggle
          onClick={() => setInspectorPinned((v) => !v)}
          title="详情面板（选中片段时自动出现）"
        >
          <PanelRight className="size-3.5" />
        </Button>
        <Popover>
          <PopoverTrigger
            render={<Button type="button" size="sm" variant="ghost" className="size-7 p-0" aria-label="操作说明" />}
          >
            <CircleHelp className="size-3.5" />
          </PopoverTrigger>
          <PopoverContent className="w-64" align="end">
            <p className="px-1 pb-1.5 text-[11px] font-bold text-ink-muted">时间线操作</p>
            <ul className="flex list-disc flex-col gap-1 px-1 pb-1 pl-5 text-[11px] leading-5 text-ink-floor">
              <li>点片段选中，Shift 点多选，Delete 删除</li>
              <li>拖动片段平移/跨轨（同类型轨），Ctrl 拖拽复制</li>
              <li>拖两端手柄 trim（最短 0.5s），S 在播放头处切分</li>
              <li>边缘靠近其他片段/播放头自动吸附（琥珀色参考线）</li>
              <li>片段交界菱形设转场（叠化/时长）</li>
              <li>纵向滚轮缩放轨道，点空白/刻度尺移动播放头</li>
              <li>轨头可静音/隐藏/锁定，底部边缘拖拽调轨高</li>
            </ul>
          </PopoverContent>
        </Popover>
      </div>

      {/* 主区 ChatCut 语法：Viewer 主导（flex-1）+ 时间线收束为底部固定带（约 1/3 高，可滚动）；
          检查器为右缘按需浮层，不占布局宽。 */}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <PreviewPlayer project={project} seekSignal={seek} controlsRef={previewControlsRef} onPlayheadMove={movePlayhead} />
          <div className="flex h-[36%] min-h-[190px] max-h-[340px] shrink-0 flex-col border-t border-line-soft" data-timeline-band>
            <TimelineCanvas
              project={project}
              pxPerSec={zoom}
              selection={selection}
              readOnly={readOnly}
              playheadRef={playheadRef}
              playheadTRef={playheadTRef}
              trackHeights={trackHeights}
              onSelect={setSelection}
              onCommit={commit}
              onSeek={handleSeek}
              onZoom={setZoom}
              onTrackResize={(trackId, height) => setTrackHeights((prev) => ({ ...prev, [trackId]: height }))}
              onDropAsset={onDropAsset}
            />
          </div>
        </div>
        {transcriptOpen ? (
          <TimelineTranscriptOverlay
            project={project}
            selection={selection}
            readOnly={readOnly}
            onSeekTime={(t) => { movePlayhead(t); handleSeek(t); }}
            onCommit={(mutate) => commit(mutate)}
          />
        ) : null}
        {inspectorVisible ? (
          <div className="absolute inset-y-2 right-[calc(0.5rem_+_var(--agent-overlay-w,0px))] z-30 w-64 overflow-hidden rounded-xl border border-line-soft bg-surface-panel/95 shadow-pop backdrop-blur-xl" data-timeline-inspector-overlay>
            <TimelineInspector
              project={project}
              selection={selection}
              readOnly={readOnly}
              onCommit={commit}
              onSelect={setSelection}
              nodeTitle={nodeTitle}
              onLocateNode={onLocateNode}
              onRegenerateClip={onRegenerateClip}
              playheadTRef={playheadTRef}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
