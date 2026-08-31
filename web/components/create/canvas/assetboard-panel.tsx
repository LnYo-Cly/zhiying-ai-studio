"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getWorkflowVisibleNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { AssetboardAssetsTab } from "./assetboard-assets-tab";
import { AssetboardCanvasTab } from "./assetboard-canvas-tab";

export function AssetboardPanel({ workflow, library, selectedNodeId, onLocateNode, onRenameNode, onDuplicateNode, onSendToAgent, onCreateAssetNode }: {
  workflow: WorkflowDocument;
  library: AssetLibrary;
  selectedNodeId: WorkflowNodeId | null;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onRenameNode: (nodeId: WorkflowNodeId, title: string) => void;
  onDuplicateNode: (nodeId: WorkflowNodeId) => void;
  onSendToAgent?: (nodeId: WorkflowNodeId) => void;
  onCreateAssetNode?: (assetId: string) => void;
}) {
  const [tab, setTab] = useState<"canvas" | "assets">("canvas");
  const [canvasQuery, setCanvasQuery] = useState("");
  const [assetsQuery, setAssetsQuery] = useState("");
  const nodeCount = getWorkflowVisibleNodes(workflow).length;
  const assetCount = library.referenceImages.length + library.characters.length + library.scenes.length + library.storyboardShots.length;

  return (
    <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink" data-assetboard-panel>
      <Tabs value={tab} onValueChange={(value) => setTab(value as "canvas" | "assets")} className="flex min-h-0 flex-1 flex-col gap-0">
        <TabsList variant="line" className="h-10 w-full shrink-0 justify-center gap-0 rounded-none border-b border-line-soft p-0">
          <TabsTrigger value="canvas" className="flex-1 text-xs font-bold">画布 <span className="ml-1 text-[10px] font-medium text-ink-floor">{nodeCount}</span></TabsTrigger>
          <TabsTrigger value="assets" className="flex-1 text-xs font-bold">资产 <span className="ml-1 text-[10px] font-medium text-ink-floor">{assetCount}</span></TabsTrigger>
        </TabsList>
        <TabsContent value="canvas" className="min-h-0 flex-1">
          <AssetboardCanvasTab workflow={workflow} selectedNodeId={selectedNodeId} query={canvasQuery} onQueryChange={setCanvasQuery} onLocateNode={onLocateNode} onRenameNode={onRenameNode} onDuplicateNode={onDuplicateNode} onSendToAgent={onSendToAgent} />
        </TabsContent>
        <TabsContent value="assets" className="min-h-0 flex-1">
          <AssetboardAssetsTab library={library} query={assetsQuery} onQueryChange={setAssetsQuery} onCreateAssetNode={onCreateAssetNode} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
