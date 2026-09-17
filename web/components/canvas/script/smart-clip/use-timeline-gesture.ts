import { useCallback, useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { ClipGestureMode } from "./timeline-clip-block";
import { DRAG_THRESHOLD_PX, laneAtY, snapTargets, snapTime, type LaneRect } from "./timeline-gestures";
import { clipDuration, clipEnd, findClip, type TimelineProject, type TimelineSelection, type TrackClip } from "./timeline-model";
import { duplicateClips, moveClips, trimClip } from "./timeline-ops";

type Commit = (mutate: (project: TimelineProject) => TimelineProject, tag?: string) => void;

type DragSession = {
  mode: ClipGestureMode;
  copy: boolean;
  clip: TrackClip;
  trackId: string;
  startX: number;
  startY: number;
  moved: boolean;
  /** move/copy 组（已过滤 locked 轨上的 clip，预览与提交一致） */
  groupIds: string[];
  lanes: LaneRect[];
  ownLane: LaneRect | null;
  targetLane: LaneRect | null;
  /** 吸附后的时间偏移（秒） */
  dt: number;
  maxSource?: number;
};

/**
 * clip 拖动手势机：pointerdown（clip-block 上报）→ 窗口级 pointermove 全程 DOM 直写
 * （transform/width/时长标签/吸附参考线/目标轨高亮），pointerup 才经 onCommit 落模型。
 * React 不随 pointermove 渲染；监听器挂稳定包装保证可摘（removeEventListener 需同一引用）。
 */
export function useTimelineGesture({ project, selection, readOnly, contentRef, playheadTRef, pxRef, onSelect, onCommit }: {
  project: TimelineProject;
  selection: TimelineSelection;
  readOnly?: boolean;
  contentRef: RefObject<HTMLDivElement | null>;
  playheadTRef: MutableRefObject<number>;
  pxRef: MutableRefObject<number>;
  onSelect: (selection: TimelineSelection) => void;
  onCommit: Commit;
}) {
  const sessionRef = useRef<DragSession | null>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const laneGlowRef = useRef<HTMLElement | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  // 吸附参考线 / 目标轨高亮（DOM 直写）
  function writeGuide(t: number | null) {
    const guide = guideRef.current;
    if (!guide) return;
    guide.style.display = t === null ? "none" : "block";
    if (t !== null) guide.style.transform = `translateX(${(t * pxRef.current).toFixed(1)}px)`;
  }
  function glowLane(lane: LaneRect | null) {
    if (laneGlowRef.current) { laneGlowRef.current.style.outline = ""; laneGlowRef.current = null; }
    if (!lane) return;
    const el = contentRef.current?.querySelector<HTMLElement>(`[data-timeline-lane="${lane.trackId}"]`);
    if (el) { el.style.outline = "1px solid var(--accent-info, #38bdf8)"; laneGlowRef.current = el; }
  }
  function measureLanes(): LaneRect[] {
    const out: LaneRect[] = [];
    contentRef.current?.querySelectorAll<HTMLElement>("[data-timeline-lane]").forEach((el) => {
      const rect = el.getBoundingClientRect();
      out.push({ trackId: el.dataset.timelineLane ?? "", kind: (el.dataset.trackKind ?? "video") as LaneRect["kind"], locked: el.dataset.locked === "1", top: rect.top, bottom: rect.bottom });
    });
    return out;
  }
  /** clip 元素 DOM 还原（React 对未变化的 style/文本不会重设，手动清掉拖拽直写）。 */
  function restoreClipEls(ids: string[]) {
    for (const id of ids) {
      const el = contentRef.current?.querySelector<HTMLElement>(`[data-timeline-clip="${id}"]`);
      if (!el) continue;
      el.style.transform = "";
      el.style.width = "";
      el.style.zIndex = "";
      const hit = findClip(projectRef.current, id);
      const label = el.querySelector<HTMLElement>("[data-timeline-clip-duration]");
      if (hit && label) label.textContent = `${clipDuration(hit.clip).toFixed(1)}s`;
    }
  }

  const implRef = useRef({ move: (_e: PointerEvent) => {}, end: (_e: PointerEvent, _commit: boolean) => {} });
  const winMove = useRef((e: PointerEvent) => implRef.current.move(e)).current;
  const winUp = useRef((e: PointerEvent) => implRef.current.end(e, true)).current;
  const winCancel = useRef((e: PointerEvent) => implRef.current.end(e, false)).current;

  implRef.current = {
    move(e) {
      const session = sessionRef.current;
      const content = contentRef.current;
      if (!session || !content) return;
      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.moved) {
        if (Math.abs(dx) < DRAG_THRESHOLD_PX && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
        session.moved = true;
      }
      const px = pxRef.current;
      const current = projectRef.current;
      const exclude = new Set(session.groupIds);
      if (session.mode === "move") {
        // 跨轨：同 kind 未锁定 lane 才算落点；源轨始终兜底
        session.targetLane = laneAtY(e.clientY, session.lanes, findClip(current, session.clip.id)?.track.kind ?? "video") ?? session.ownLane;
        const targetTrack = current.tracks.find((track) => track.id === session.targetLane?.trackId);
        const targets = snapTargets(targetTrack ?? current.tracks.find((track) => track.id === session.trackId)!, exclude, playheadTRef.current);
        const rawDt = dx / px;
        const startSnap = snapTime(session.clip.start + rawDt, targets, px);
        const endSnap = snapTime(clipEnd(session.clip) + rawDt, targets, px);
        let guideT: number | null = null;
        if (startSnap.guideT !== null) { session.dt = startSnap.t - session.clip.start; guideT = startSnap.guideT; }
        else if (endSnap.guideT !== null) { session.dt = endSnap.t - clipEnd(session.clip); guideT = endSnap.guideT; }
        else session.dt = rawDt;
        writeGuide(guideT);
        glowLane(session.targetLane && session.targetLane.trackId !== session.trackId ? session.targetLane : null);
        for (const id of session.groupIds) {
          const el = content.querySelector<HTMLElement>(`[data-timeline-clip="${id}"]`);
          const hit = findClip(current, id);
          if (!el || !hit) continue;
          const own = session.lanes.find((lane) => lane.trackId === hit.track.id);
          const cross = session.targetLane && own && session.targetLane.kind === hit.track.kind ? session.targetLane.top - own.top : 0;
          el.style.transform = `translate(${(session.dt * px).toFixed(1)}px, ${cross.toFixed(1)}px)`;
          el.style.zIndex = "30";
        }
        return;
      }
      // trim：吸附只对同一边缘（in=start 缘 / out=end 缘），候选=本轨其他 clip + 播放头 + 零点
      const track = current.tracks.find((item) => item.id === session.trackId);
      if (!track) return;
      const targets = snapTargets(track, exclude, playheadTRef.current);
      const el = content.querySelector<HTMLElement>(`[data-timeline-clip="${session.clip.id}"]`);
      if (session.mode === "in") {
        const snap = snapTime(session.clip.start + dx / px, targets, px);
        session.dt = snap.t - session.clip.start;
        writeGuide(snap.guideT);
        if (el) {
          el.style.width = `${Math.max(0.5 * px, (clipDuration(session.clip) - session.dt) * px)}px`;
          el.style.transform = `translateX(${(session.dt * px).toFixed(1)}px)`;
          const label = el.querySelector<HTMLElement>("[data-timeline-clip-duration]");
          if (label) label.textContent = `${Math.max(0.5, clipDuration(session.clip) - session.dt).toFixed(1)}s`;
        }
      } else {
        const snap = snapTime(clipEnd(session.clip) + dx / px, targets, px);
        session.dt = snap.t - clipEnd(session.clip);
        writeGuide(snap.guideT);
        if (el) {
          el.style.width = `${Math.max(0.5 * px, (clipDuration(session.clip) + session.dt) * px)}px`;
          const label = el.querySelector<HTMLElement>("[data-timeline-clip-duration]");
          if (label) label.textContent = `${Math.max(0.5, clipDuration(session.clip) + session.dt).toFixed(1)}s`;
        }
      }
    },
    end(_e, commit) {
      const session = sessionRef.current;
      sessionRef.current = null;
      window.removeEventListener("pointermove", winMove);
      window.removeEventListener("pointerup", winUp);
      window.removeEventListener("pointercancel", winCancel);
      if (!session) return;
      const moved = session.moved;
      restoreClipEls(session.mode === "move" ? session.groupIds : [session.clip.id]);
      writeGuide(null);
      glowLane(null);
      if (!moved || !commit) return;
      const { clip } = session;
      if (session.mode === "move") {
        const { dt, groupIds } = session;
        const targetId = session.targetLane?.trackId;
        if (session.copy) commitRef.current((p) => duplicateClips(p, groupIds, dt));
        else commitRef.current((p) => moveClips(p, groupIds, dt, targetId));
        return;
      }
      const dt = session.dt;
      commitRef.current((p) => session.mode === "in"
        ? trimClip(p, clip.id, { start: clip.start + dt, inPoint: clip.inPoint + dt }, session.maxSource)
        : trimClip(p, clip.id, { outPoint: clip.outPoint + dt }, session.maxSource));
    },
  };

  /** clip pointerdown：先处理选择语义（Shift 增减选、未选中即选中），再开手势。 */
  const startClipGesture = useCallback((e: ReactPointerEvent<HTMLDivElement>, clip: TrackClip, mode: ClipGestureMode, maxSource?: number) => {
    const hit = findClip(projectRef.current, clip.id);
    if (!hit) return;
    const current = selectionRef.current?.ids ?? [];
    if (e.shiftKey) {
      const next = current.includes(clip.id) ? current.filter((id) => id !== clip.id) : [...current, clip.id];
      onSelect(next.length ? { kind: "clip", ids: next } : null);
      return;
    }
    const group = current.includes(clip.id) ? current : [clip.id];
    if (!current.includes(clip.id)) onSelect({ kind: "clip", ids: [clip.id] });
    if (readOnly || hit.track.locked) return;
    const movable = group.filter((id) => { const found = findClip(projectRef.current, id); return found && !found.track.locked; });
    const lanes = measureLanes();
    sessionRef.current = {
      mode, copy: mode === "move" && (e.ctrlKey || e.metaKey), clip, trackId: hit.track.id,
      startX: e.clientX, startY: e.clientY, moved: false,
      groupIds: movable, lanes,
      ownLane: lanes.find((lane) => lane.trackId === hit.track.id) ?? null,
      targetLane: null, dt: 0, maxSource,
    };
    window.addEventListener("pointermove", winMove);
    window.addEventListener("pointerup", winUp);
    window.addEventListener("pointercancel", winCancel);
  }, [onSelect, readOnly, winMove, winUp, winCancel]);

  // 组件卸载兜底：摘掉手势窗口监听
  useEffect(() => () => {
    window.removeEventListener("pointermove", winMove);
    window.removeEventListener("pointerup", winUp);
    window.removeEventListener("pointercancel", winCancel);
  }, [winMove, winUp, winCancel]);

  return { startClipGesture, guideRef };
}
