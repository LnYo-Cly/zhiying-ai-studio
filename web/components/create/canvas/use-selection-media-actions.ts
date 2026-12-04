"use client";

import { useMemo, useRef, useState } from "react";
import type { NodeGroupKind, WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { collectSelectionMedia, downloadMediaItems, saveMediaItemsToLibrary } from "@/lib/zhiying/node-media-export";
import { countPromotableDraftNodes, countRunnableNodes, promoteSelectedDraftVideos, runSelectionGeneration } from "./run-selection-generation";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";

/** 多选栏 props + 保存/下载动作（压 workspace-view 行数）。 */
export function useSelectionMediaActions(args: {
  projectId: string | undefined;
  selectedNodeIds: Iterable<string> | undefined;
  visibleNodes: WorkflowNode[];
  setBanner: (message: string) => void;
  arrangeSelectedNodes: (ids: string[]) => void;
  duplicateNode: (id: string) => void;
  duplicateNodes?: (ids: string[]) => void;
  groupSelectedNodes: (ids: string[], kind?: NodeGroupKind | "normal") => void;
  batchConnectSelectedNodes: (ids: string[]) => void;
  sendSelectionToChat: (ids: string[]) => void;
  /** 打组运行依赖：完整 workflow + 提交回写。 */
  workflow: WorkflowDocument;
  applyComposerSubmission: (
    nodeId: string,
    submission: ComposerSubmission,
    prompt: string,
    options?: { imageIndex?: number; draft?: Omit<ComposerDraft, "clientRequestId">; deriveToNewNode?: boolean },
  ) => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const ids = useMemo(() => [...(args.selectedNodeIds ?? [])], [args.selectedNodeIds]);
  const multiSelectNodes = useMemo(
    () => args.visibleNodes.filter((node) => ids.includes(node.id)),
    [args.visibleNodes, ids],
  );

  const runnableCount = countRunnableNodes(args.workflow, ids);
  const promotableDraftCount = countPromotableDraftNodes(args.workflow, ids);
  async function runGeneration() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await runSelectionGeneration({ workflow: args.workflow, projectId: args.projectId, setBanner: args.setBanner, applyComposerSubmission: args.applyComposerSubmission }, ids);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function runPromoteDrafts() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await promoteSelectedDraftVideos({ workflow: args.workflow, projectId: args.projectId, setBanner: args.setBanner, applyComposerSubmission: args.applyComposerSubmission }, ids);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function run(mode: "save" | "download") {
    if (busyRef.current) return;
    const items = collectSelectionMedia(multiSelectNodes);
    if (!items.length) {
      args.setBanner("选中节点没有可导出的图片/视频/音频。");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      if (mode === "download") {
        const result = await downloadMediaItems(items);
        args.setBanner(result.skipped ? `已下载 ${result.ok} 项，跳过 ${result.skipped} 项。` : `已下载 ${result.ok} 项媒体。`);
        return;
      }
      const projectId = String(args.projectId || "").trim();
      if (!projectId || projectId === "local-canvas") {
        args.setBanner("请先打开已保存项目再保存到资产。");
        return;
      }
      const result = await saveMediaItemsToLibrary(projectId, items);
      args.setBanner(result.ok
        ? `已保存 ${result.ok} 项到资产库${result.skipped ? `，失败 ${result.skipped}` : ""}。`
        : `保存失败：${result.errors[0] ?? "无可用媒体"}`);
    } catch (error) {
      args.setBanner("导出失败：" + (error instanceof Error ? error.message : "请重试"));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return {
    multiSelectProps: {
      multiSelectNodes,
      onArrangeSelection: () => args.arrangeSelectedNodes(ids),
      onDuplicateSelection: () => {
        if (args.duplicateNodes) args.duplicateNodes(ids);
        else ids.forEach((id) => args.duplicateNode(id));
      },
      onGroupSelection: () => args.groupSelectedNodes(ids),
      onGroupStoryboardSelection: () => args.groupSelectedNodes(ids, "storyboard"),
      onGroupReferenceSelection: () => args.groupSelectedNodes(ids, "reference"),
      onBatchConnectSelection: () => args.batchConnectSelectedNodes(ids),
      onAddSelectionToChat: () => args.sendSelectionToChat(ids),
      multiSelectBusy: busy,
      onSaveSelectionToAssets: () => { void run("save"); },
      onBatchDownloadSelection: () => { void run("download"); },
      onRunSelection: () => { void runGeneration(); },
      runnableSelectionCount: runnableCount,
      onPromoteDraftSelection: () => { void runPromoteDrafts(); },
      promotableDraftSelectionCount: promotableDraftCount,
    },
  };
}
