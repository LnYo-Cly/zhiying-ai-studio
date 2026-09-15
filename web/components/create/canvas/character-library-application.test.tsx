/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { dispatchCharacterLibraryApply } from "./canvas-menu-resource";
import { CHARACTER_LIBRARY_STATIC } from "@/lib/zhiying/character-library-static";
import { createEmptyWorkflow, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { useCanvasNodeMutations } from "../hooks/use-canvas-node-mutations";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function Harness() {
  const [workflow, setWorkflow] = useState(createEmptyWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  const [, setSelectedEdgeId] = useState<null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [composerNodeId, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
  const [detailNodeId, setDetailNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextNodeId, setRichTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [editingTextNodeId, setEditingTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<null>(null);
  const [banner, setBanner] = useState("");
  const [snapshots, setSnapshots] = useState(0);
  const selectedNode = selectedNodeId ? workflow.nodes.find((node) => node.id === selectedNodeId) : undefined;

  useCanvasNodeMutations({
    workflow,
    selectedNodeId,
    selectedNode,
    menuAnchorNodeId,
    menuPosition,
    composerNodeId,
    detailNodeId,
    richTextNodeId,
    editingTextNodeId,
    setWorkflow,
    setSelectedNodeId,
    setSelectedEdgeId,
    setComposerNodeId,
    setDetailNodeId,
    setRichTextNodeId,
    setEditingTextNodeId,
    setMenuOpen,
    setMenuAnchorNodeId,
    setMenuPosition,
    setConnectionDraft,
    setBanner,
    readOnly: false,
    pushCanvasSnapshot: () => setSnapshots((value) => value + 1),
    findFallbackSelectedNodeId: () => null,
  });

  const node = selectedNodeId ? workflow.nodes.find((item) => item.id === selectedNodeId) : undefined;
  return <div data-selected-id={selectedNodeId ?? ""} data-node-kind={node?.kind ?? ""} data-character-id={String(node?.config.characterId ?? "")} data-character-name={String(node?.config.characterName ?? "")} data-reference-count={String(Array.isArray(node?.config.referenceSet) ? node.config.referenceSet.length : 0)} data-snapshot-count={snapshots} data-banner={banner} data-menu-open={menuOpen} data-connection-draft={String(connectionDraft)} />;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("角色库应用事件经现有节点变更 Hook 创建并选中带元数据的 character 节点", () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));

  const entry = CHARACTER_LIBRARY_STATIC[0]!;
  act(() => dispatchCharacterLibraryApply(entry));

  const state = host.querySelector("div")!;
  expect(state.dataset.nodeKind).toBe("character");
  expect(state.dataset.characterId).toBe(entry.id);
  expect(state.dataset.characterName).toBe(entry.name);
  expect(state.dataset.referenceCount).toBe("12");
  expect(state.dataset.selectedId).toMatch(/^node_/u);
  expect(state.dataset.snapshotCount).toBe("1");
  expect(state.dataset.menuOpen).toBe("false");
});
