"use client";

import { useCallback, useLayoutEffect, useState, type ReactNode } from "react";
import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { COMPOSER_ESTIMATED_HEIGHT, COMPOSER_SCREEN_WIDTH, composerAnchorFor } from "@/components/canvas/composer-geometry";
import { NodeLocalComposer } from "@/components/canvas/node-local-composer";
import { NodeTaskComposer } from "./node-task-composer";
import type { NodeTaskSubmitFn } from "@/components/canvas/use-node-task";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import type { ComposerSettingsPatch } from "@/components/canvas/node-local-composer-types";

/** 视口尺寸（带 resize 监听）：锚点钳制需要实时宽高。 */
function useViewportSize() {
  const [size, setSize] = useState({ width: 1280, height: 800 });
  useLayoutEffect(() => {
    const sync = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  return size;
}

/** 点击节点弹窗的共用壳（对齐影策节点下展开）：视觉容器由 composer
 *  自带的卡片承担——壳只做锚点定位，不带 padding/背景/描边，避免卡片外多套一层。
 *
 *  行内 left/top/translate 覆盖 DialogContent 的居中底座（Tailwind v4 原生
 *  translate 属性，行内样式优先）；翻转判定用实测高度，首帧用预估高度。
 *
 *  非 modal + 不响应外部点击关闭：画布是主操作面，点别的节点要能切换/继续操作，
 *  点空白由画布自身的清选择逻辑收起本面板；遮罩 pointer-events-none + 透明（Base UI
 *  底座自带压暗与模糊，不盖掉就像模态弹窗）。 */
function ComposerDialogShell({ node, zoom, pan, onClose, children }: { node: WorkflowNode; zoom: number; pan: WorkflowPoint; onClose: () => void; children: ReactNode }) {
  const viewport = useViewportSize();
  const [measuredHeight, setMeasuredHeight] = useState(COMPOSER_ESTIMATED_HEIGHT);
  const anchor = composerAnchorFor(node.box, zoom, pan, viewport, COMPOSER_SCREEN_WIDTH, measuredHeight);
  // Base UI Portal 晚挂载：layout effect 跑时 measure div 尚未提交（object ref 恒 null，
  // 实测），重测永远不跑、高度卡死在 350 预估 → 翻转时与节点脱开一大截。
  // 回调 ref 在节点真实挂载时必触发，兼做 RO 观察（React 19 支持返回清理函数）。
  const measureRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const sync = () => {
      const height = el.offsetHeight;
      if (height) setMeasuredHeight((prev) => (Math.abs(height - prev) > 2 ? height : prev));
    };
    sync();
    // composer 内部异步内容（模型列表/图片）长高不触发壳重渲，用 RO 跟着走。
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <Dialog open modal={false} disablePointerDismissal onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-label={`${node.title} 提示词`}
        className="max-w-[700px] gap-0 rounded-none bg-transparent p-0 ring-0 sm:max-w-[700px]"
        style={{ left: anchor.x, top: anchor.y, translate: "-50% 0" }}
        showCloseButton={false}
        // 非 modal 画布浮层：遮罩只放行指针还不够——Base UI 底座自带 bg-black/10 +
        // backdrop-blur-xs，不盖掉全画布会被压暗+模糊，看着像模态弹窗。
        overlayClassName="pointer-events-none bg-transparent supports-backdrop-filter:backdrop-blur-none"
        data-node-composer-dialog
        data-node-id={node.id}
        {...(anchor.flipped ? { "data-composer-flipped": "" } : {})}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <DialogTitle className="sr-only">{node.title} 提示词</DialogTitle>
        <div ref={measureRef}>{children}</div>
      </DialogContent>
    </Dialog>
  );
}

/** 生成类节点（文本/图片/视频/音频）弹窗：内容为 NodeLocalComposer。 */
export function NodeComposerDialog({
  node,
  zoom,
  pan,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  models,
  currentModel,
  onClose,
  onOpenTextEditor,
  onExpandTextEditor,
  onPromptCommit,
  onSwitchModel,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
  onReferencePickModeChange,
  onSubmissionChange,
  onSettingsCommit,
}: {
  node: WorkflowNode;
  zoom: number;
  pan: WorkflowPoint;
  projectId?: string;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  models: ModelCatalogItem[];
  currentModel: string;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onExpandTextEditor: () => void;
  onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
  onReferencePickModeChange: (active: boolean) => void;
  onSubmissionChange: (submission: ComposerSubmission, prompt: string, draft: Omit<ComposerDraft, "clientRequestId">, options?: { deriveToNewNode?: boolean }) => void;
  /** 面板/@ 参数 token 改动 → 写回节点 content。 */
  onSettingsCommit?: (patch: ComposerSettingsPatch) => void;
}) {
  return (
    <ComposerDialogShell node={node} zoom={zoom} pan={pan} onClose={onClose}>
      <NodeLocalComposer
        node={node}
        projectId={projectId}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onReferencePickModeChange={onReferencePickModeChange}
        models={models}
        currentModel={currentModel}
        screenWidth={COMPOSER_SCREEN_WIDTH}
        onClose={onClose}
        onOpenTextEditor={onOpenTextEditor}
        onExpandTextEditor={onExpandTextEditor}
        onPromptCommit={onPromptCommit}
        onSwitchModel={onSwitchModel}
        onSubmissionChange={onSubmissionChange}
        onTokenFocus={onTokenFocus}
        onSettingsCommit={onSettingsCommit}
      />
    </ComposerDialogShell>
  );
}

/** 业务任务节点（剪辑/导演）弹窗：内容为 NodeTaskComposer。 */
export function NodeTaskComposerDialog({
  node,
  zoom,
  pan,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  onClose,
  onPromptCommit,
  onSubmitTask,
  onOpenDirector,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
}: {
  node: WorkflowNode;
  zoom: number;
  pan: WorkflowPoint;
  projectId?: string;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onSubmitTask: NodeTaskSubmitFn;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
}) {
  return (
    <ComposerDialogShell node={node} zoom={zoom} pan={pan} onClose={onClose}>
      <NodeTaskComposer
        node={node}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        projectId={projectId}
        screenWidth={COMPOSER_SCREEN_WIDTH}
        onClose={onClose}
        onPromptCommit={onPromptCommit}
        onSubmitTask={onSubmitTask}
        onOpenDirector={onOpenDirector}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onTokenFocus={onTokenFocus}
      />
    </ComposerDialogShell>
  );
}
