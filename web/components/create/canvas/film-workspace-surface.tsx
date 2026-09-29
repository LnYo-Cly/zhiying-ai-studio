"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { NodeContent, WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { canExportInBrowser, exportTimeline } from "@/lib/zhiying/timeline-export/export-timeline";
import { storyboardRowsKey } from "@/components/canvas/script/smart-clip/timeline-io";
import { firstTrackOfKind, type TimelineProject } from "@/components/canvas/script/smart-clip/timeline-model";
import { storyboardFilmRows } from "@/components/canvas/script/film-tab-rows";
import { TimelineEditor, type TimelineBgmOption } from "@/components/canvas/script/smart-clip/timeline-ui";
import { TimelineExportDialog, type TimelineExportState } from "@/components/canvas/script/smart-clip/timeline-export-dialog";
import {
  createFilmTimelineNode, deliverAssetToTimeline, filmTimelineNodes, initTimelineForNode,
  nodeStoryboardKey, nodeTimeline, resolveDeliverableAsset, smartClipContentWith, storyboardAspectRatio,
} from "@/components/canvas/script/smart-clip/film-timeline-store";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { dispatchClipRegenerate } from "@/components/canvas/script/smart-clip/clip-regenerate";

/** clip.srcUrl 需按 assetId 重签：storage:// 等浏览器不可达 scheme、空值（重签失败残留），
 *  或签名 expires（秒级 unix）临近——提前 60s 刷新；非签名 URL 视为不过期。 */
function clipUrlStale(srcUrl: string): boolean {
  if (!srcUrl || srcUrl.startsWith("storage://")) return true;
  const match = /[?&]expires=(\d+)/.exec(srcUrl);
  return match ? Number(match[1]) * 1000 < Date.now() + 60_000 : false;
}

/** 资产板「投递到时间线」自定义事件（与 zhiying:canvas-upload-media 同一惯例）。 */
export const TIMELINE_DELIVER_EVENT = "zhiying:timeline-deliver";
/** 成片节点双击「打开剪辑页签」事件：detail.nodeId 指定要激活的时间线节点。 */
export const TIMELINE_OPEN_EVENT = "zhiying:timeline-open";

/** 资产双击投递入口（资产板行/剪辑页签双击共用）：派发事件，本 surface 侧监听落轨。 */
export function dispatchTimelineDeliver(assetId: string, nodeId?: string) {
  window.dispatchEvent(new CustomEvent(TIMELINE_DELIVER_EVENT, { detail: { assetId, nodeId } }));
}

/**
 * 剪辑工作区视图：成片节点（smart-clip）= 时间线，多节点即多时间线。
 * - 首次进入自动建片（无节点时）/ 自动初始化（节点无 timeline 时），故事板优先、连入媒体兜底。
 * - 写回走 handleNodeContentChange → prop-patch（协作/持久化沿用既有链路）；
 *   用户确认级操作（重建/投递）先压画布快照，编辑 commit 由 TimelineEditor 报 meta.snapshot。
 * - 剪辑器常驻挂载（CanvasViewSurface keep-alive），active=false 时快捷键自熄。
 */
export function FilmWorkspaceSurface({ workflow, active, readOnly, assetLibrary, projectTitle, onNodeContentChange, setWorkflowSynced, pushCanvasSnapshot, onRenameNode, onDeleteNode, onLocateNode, onOpenWorkflow, setBanner }: {
  workflow: WorkflowDocument;
  /** 剪辑页签可见（自动初始化只在可见时发生；keep-alive 隐藏不触发）。 */
  active: boolean;
  readOnly?: boolean;
  assetLibrary: AssetLibrary;
  projectTitle?: string;
  onNodeContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  setWorkflowSynced: (value: WorkflowDocument | ((current: WorkflowDocument) => WorkflowDocument)) => void;
  pushCanvasSnapshot: () => void;
  onRenameNode: (nodeId: WorkflowNodeId, title: string) => void;
  onDeleteNode: (nodeId: WorkflowNodeId) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onOpenWorkflow: () => void;
  setBanner: (message: string) => void;
}) {
  const timelines = useMemo(() => filmTimelineNodes(workflow), [workflow]);
  const [activeId, setActiveId] = useState<WorkflowNodeId | undefined>(undefined);
  const activeNode = timelines.find((node) => node.id === activeId) ?? timelines[0];
  const project = activeNode ? nodeTimeline(activeNode) : null;
  const rows = useMemo(() => storyboardFilmRows(workflow), [workflow]);
  const aspectRatio = useMemo(() => storyboardAspectRatio(workflow), [workflow]);
  const workflowRef = useRef(workflow);
  workflowRef.current = workflow;
  const activeRef = useRef(activeNode);
  activeRef.current = activeNode;
  /** 编辑器播放头时间（注入 TimelineEditor；资产双击「追加到播放头后」读它）。 */
  const playheadTRef = useRef(0);

  // 故事板结构指纹：初始化时记入节点 content；后续偏离 → stale 警告（不静默覆盖用户剪辑）。
  const storyboardStale = Boolean(project && activeNode && nodeStoryboardKey(activeNode) !== undefined && nodeStoryboardKey(activeNode) !== storyboardRowsKey(rows));

  const writeProject = useCallback((nodeId: WorkflowNodeId, next: TimelineProject, storyboardKey?: string) => {
    const node = workflowRef.current.nodes.find((item) => item.id === nodeId);
    onNodeContentChange(nodeId, smartClipContentWith(next, node?.content, storyboardKey));
  }, [onNodeContentChange]);

  const createTimeline = useCallback(() => {
    pushCanvasSnapshot();
    const result = createFilmTimelineNode(workflowRef.current, { aspectRatio });
    if (result.nodeId) {
      setWorkflowSynced(result.workflow);
      setActiveId(result.nodeId);
      setBanner("已新建成片时间线。");
    }
  }, [aspectRatio, pushCanvasSnapshot, setBanner, setWorkflowSynced]);

  // 首次进入剪辑页签：无成片节点 → 自动建一个；有节点无 timeline → 就地初始化。
  // autoInitRef 防 effect 抖动重复写（每节点/空态只尝试一次）。
  const autoInitRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!active || readOnly) return;
    if (!timelines.length) {
      if (autoInitRef.current.has("*")) return;
      autoInitRef.current.add("*");
      pushCanvasSnapshot();
      const result = createFilmTimelineNode(workflowRef.current, { aspectRatio });
      if (result.nodeId) { setWorkflowSynced(result.workflow); setActiveId(result.nodeId); }
      return;
    }
    const node = timelines.find((item) => !nodeTimeline(item));
    if (!node || autoInitRef.current.has(node.id)) return;
    autoInitRef.current.add(node.id);
    const init = initTimelineForNode(workflowRef.current, node.id, aspectRatio);
    writeProject(node.id, init.project, init.storyboardKey);
  }, [active, readOnly, timelines, aspectRatio, pushCanvasSnapshot, setWorkflowSynced, writeProject]);

  // clip.srcUrl 是投递时固化的签名 URL，过期后资产 403（节点侧由 assets 元数据刷新）。
  // 进入/切换时间线时把过期或不可达（storage://）clip 的 srcUrl 重解析为新 deliveryUrl 写回——
  // 只在有过期 clip 时发请求、有差异才写回，普通编辑不产生额外持久化。
  const projectId = workflow.projectId;
  useEffect(() => {
    if (!project || !activeNode) return;
    const stale = project.tracks.flatMap((t) => t.clips).filter((c) => c.assetId && clipUrlStale(c.srcUrl));
    if (!stale.length) return;
    let alive = true;
    void resolveAssetDeliveryUrls(projectId, stale.map((c) => c.assetId), { forceRefresh: true }).then((urls) => {
      if (!alive) return;
      const patch = new Map<string, string>();
      stale.forEach((clip, i) => { const url = urls[i]; if (url && url !== clip.srcUrl) patch.set(clip.id, url); });
      if (!patch.size) return;
      writeProject(activeNode.id, { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => patch.has(c.id) ? { ...c, srcUrl: patch.get(c.id)! } : c) })) });
    });
    return () => { alive = false; };
  }, [project, activeNode, projectId, writeProject]);

  const handleProjectChange = useCallback((next: TimelineProject, meta?: { snapshot?: boolean }) => {
    const node = activeRef.current;
    if (!node) return;
    if (meta?.snapshot) pushCanvasSnapshot();
    writeProject(node.id, next);
  }, [pushCanvasSnapshot, writeProject]);

  // 故事板同步 = 产出一个新时间线版本（新建 smart-clip 节点），不覆盖当前剪辑（规格 §7）。
  const handleSyncStoryboard = useCallback(() => {
    const node = activeRef.current;
    if (!node || readOnly) return;
    pushCanvasSnapshot();
    const result = createFilmTimelineNode(workflowRef.current, { aspectRatio, title: `${node.title} · 同步` });
    if (result.nodeId) {
      setWorkflowSynced(result.workflow);
      setActiveId(result.nodeId);
      setBanner(`已按当前故事板新建时间线（原剪辑「${node.title}」保留）。`);
    }
  }, [aspectRatio, pushCanvasSnapshot, readOnly, setBanner, setWorkflowSynced]);

  /** 资产投递统一入口：lane 拖放（带轨/时间）与资产板双击（追加到对应轨播放头处）共用。 */
  const deliverAsset = useCallback((assetId: string, at: { trackId?: string; start: number }) => {
    const node = activeRef.current;
    const current = node ? nodeTimeline(node) : null;
    if (!node || !current) return;
    const asset = resolveDeliverableAsset(workflowRef.current, assetLibrary, assetId);
    if (!asset) { setBanner("该资产暂不可投递到时间线（找不到可用媒体地址）。"); return; }
    const next = deliverAssetToTimeline(current, asset, at);
    if (!next) {
      setBanner(asset.mediaType === "audio" ? "音频资产只能投递到音频轨。" : "视频/图片资产只能投递到视频轨，或目标轨已锁定。");
      return;
    }
    pushCanvasSnapshot();
    writeProject(node.id, next);
    setBanner(`已将「${asset.title}」投递到时间线。`);
  }, [assetLibrary, pushCanvasSnapshot, setBanner, writeProject]);

  const handleLaneDrop = useCallback((assetId: string, at: { trackId: string; start: number }) => deliverAsset(assetId, at), [deliverAsset]);

  // 资产板双击投递：追加到 kind 匹配的首条轨播放头处（落点重叠由 deliverAssetToTimeline 钳制）。
  useEffect(() => {
    const onDeliver = (event: Event) => {
      const assetId = (event as CustomEvent<{ assetId?: string; nodeId?: string }>).detail?.assetId;
      const nodeId = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
      const node = activeRef.current;
      const current = node ? nodeTimeline(node) : null;
      if (!node || !current) { setBanner("剪辑页签还没有可用时间线。"); return; }
      // 节点直投：assetId 缺省时从节点 content 反查
      const sourceContent = nodeId ? workflowRef.current.nodes.find((n) => n.id === nodeId)?.content : undefined;
      const resolvedId = assetId ?? (sourceContent && "assetIds" in sourceContent ? sourceContent.assetIds?.[0] : undefined);
      if (!resolvedId) { setBanner("该资产还没有可用媒体，无法投递。"); return; }
      const asset = resolveDeliverableAsset(workflowRef.current, assetLibrary, resolvedId);
      const kind = asset?.mediaType === "audio" ? "audio" : "video";
      const track = firstTrackOfKind(current, kind);
      // 「追加到当前轨播放头后」：落位点 = 播放头时间（重叠由 deliverAssetToTimeline 钳制）。
      const start = Math.max(0, playheadTRef.current);
      deliverAsset(resolvedId, { trackId: track?.id, start });
    };
    window.addEventListener(TIMELINE_DELIVER_EVENT, onDeliver);
    return () => window.removeEventListener(TIMELINE_DELIVER_EVENT, onDeliver);
  }, [assetLibrary, deliverAsset, setBanner]);

  // 成片节点卡双击：激活对应该节点的时间线（视图切换由 workspace-view 监听同一事件）。
  useEffect(() => {
    const onOpen = (event: Event) => {
      const nodeId = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId as WorkflowNodeId | undefined;
      if (nodeId && filmTimelineNodes(workflowRef.current).some((node) => node.id === nodeId)) setActiveId(nodeId);
    };
    window.addEventListener(TIMELINE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(TIMELINE_OPEN_EVENT, onOpen);
  }, []);

  const handleLocateSource = useCallback((nodeId: string) => {
    onOpenWorkflow();
    onLocateNode(nodeId as WorkflowNodeId);
  }, [onLocateNode, onOpenWorkflow]);

  // 导出：WebCodecs 能力探测 → 不支持则禁用按钮并说明（不放假按钮）。
  const [exportSupported, setExportSupported] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void canExportInBrowser().then((ok) => { if (alive) setExportSupported(ok); }).catch(() => { if (alive) setExportSupported(false); });
    return () => { alive = false; };
  }, []);
  const exportDisabledReason = exportSupported === false
    ? "当前浏览器不支持 WebCodecs 视频编码（需 Chrome/Edge 94+ 或 Safari 16.4+ 桌面版），无法在本地合成导出。"
    : exportSupported === null ? "正在检测浏览器编码能力…" : undefined;
  const [exportState, setExportState] = useState<TimelineExportState | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  const runExport = useCallback(async () => {
    const node = activeRef.current;
    const current = node ? nodeTimeline(node) : null;
    if (!current) return;
    setExportState({ phase: "working", label: "准备合成…" });
    try {
      const blob = await exportTimeline(current, (p) => {
        if (mountedRef.current) setExportState({ phase: "working", label: `${p.phase === "audio" ? "混音" : p.phase === "video" ? "合成画面" : "封装"} ${p.percent}%` });
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${((node?.title ?? projectTitle)?.trim() || "成片").replace(/[\\/:*?"<>|]/gu, "-").slice(0, 40) || "成片"}.mp4`;
      anchor.click();
      URL.revokeObjectURL(url);
      if (mountedRef.current) setExportState({ phase: "succeeded" });
    } catch (error) {
      if (mountedRef.current) setExportState({ phase: "failed", text: error instanceof Error ? error.message : "导出失败，请重试" });
    }
  }, [projectTitle]);

  const bgmOptions = useMemo<TimelineBgmOption[]>(() => workflow.nodes
    .filter((node) => node.kind === "audio" && node.content?.kind === "audio")
    .map((node) => ({
      nodeId: node.id,
      assetId: node.content?.kind === "audio" ? node.content.assetIds?.[0] : undefined,
      label: node.title,
      srcUrl: node.content?.kind === "audio" ? node.content.audioUrl : undefined,
    })), [workflow.nodes]);
  const nodeTitle = useCallback((nodeId: string) => workflowRef.current.nodes.find((node) => node.id === nodeId)?.title, []);

  if (!project || !activeNode) {
    return (
      <div className="grid size-full place-items-center bg-surface-app" data-film-surface-empty>
        <div className="flex max-w-sm flex-col items-center text-center">
          <Clapperboard className="mb-3 size-10 text-ink-floor" aria-hidden />
          <p className="text-sm font-bold text-ink">还没有成片时间线</p>
          <p className="mb-3 mt-1 text-xs leading-5 text-ink-muted">
            成片时间线对应画布上的「智能剪辑」节点：可从故事板一键初始化，或把资产板素材拖进轨道。
          </p>
          {readOnly ? null : (
            <Button type="button" size="sm" className="gap-1 text-xs" onClick={createTimeline}>
              <Plus className="size-3" /> 新建成片时间线
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="size-full bg-surface-app pt-14" data-film-surface>
      <TimelineEditor
        project={project}
        timelines={timelines.map((node) => ({ id: node.id, title: node.title }))}
        activeTimelineId={activeNode.id}
        storyboardStale={storyboardStale}
        readOnly={readOnly}
        active={active}
        bgmOptions={bgmOptions}
        exportDisabledReason={exportDisabledReason}
        nodeTitle={nodeTitle}
        playheadTRef={playheadTRef}
        onProjectChange={handleProjectChange}
        onSelectTimeline={(id) => setActiveId(id as WorkflowNodeId)}
        onCreateTimeline={readOnly ? undefined : createTimeline}
        onRenameTimeline={readOnly ? undefined : (id, title) => onRenameNode(id as WorkflowNodeId, title)}
        onDeleteTimeline={readOnly ? undefined : (id) => { onDeleteNode(id as WorkflowNodeId); if (id === activeNode.id) setActiveId(undefined); }}
        onSyncStoryboard={handleSyncStoryboard}
        onLocateNode={handleLocateSource}
        onRegenerateClip={readOnly ? undefined : dispatchClipRegenerate}
        onExport={runExport}
        onDropAsset={handleLaneDrop}
      />
      <TimelineExportDialog state={exportState} onClose={() => setExportState(null)} />
    </div>
  );
}
