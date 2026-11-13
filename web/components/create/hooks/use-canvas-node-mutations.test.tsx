/** @vitest-environment jsdom */

/**
 * 画布节点变更（use-canvas-node-mutations）回归。此前函数覆盖 9.1%。
 *
 * 用带状态的 harness 挂载 hook：setter 是真 state，因此能断言「节点被选中/菜单被关/
 * 草稿被清/横幅文案」这类副作用，而不只是最终 workflow。
 */

import assert from "node:assert/strict";
import { act, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { useCanvasNodeMutations } from "./use-canvas-node-mutations";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

type Api = ReturnType<typeof useCanvasNodeMutations>;

function seed(...kinds: Array<Parameters<typeof addWorkflowNode>[1]>): { workflow: WorkflowDocument; ids: WorkflowNodeId[] } {
  let workflow = createEmptyWorkflow();
  const ids: WorkflowNodeId[] = [];
  for (const kind of kinds) {
    const result = addWorkflowNode(workflow, kind, { x: 100, y: 100 });
    workflow = result.workflow;
    ids.push(result.nodeId!);
  }
  return { workflow, ids };
}

function mount(workflow: WorkflowDocument) {
  const state: {
    api: Api | null;
    workflow: WorkflowDocument;
    selectedNodeId: WorkflowNodeId | null;
    menuOpen: boolean;
    menuAnchorNodeId: WorkflowNodeId | null;
    menuPosition: WorkflowPoint | null;
    connectionDraft: unknown;
    banner: string;
    snapshots: number;
    anchor: WorkflowNodeId | null;
    setAnchor: (next: WorkflowNodeId | null) => void;
  } = { api: null, workflow, selectedNodeId: null, menuOpen: true, menuAnchorNodeId: null, menuPosition: { x: 10, y: 10 }, connectionDraft: { from: "x" }, banner: "", snapshots: 0, anchor: null, setAnchor: () => {} };

  function Harness({ initial, anchor }: { initial: WorkflowDocument; anchor: WorkflowNodeId | null }) {
    const [doc, setDoc] = useState(initial);
    const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
    const [menuOpen, setMenuOpen] = useState(true);
    const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
    const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>({ x: 10, y: 10 });
    const [connectionDraft, setConnectionDraft] = useState<unknown>({ from: "x" });
    const [banner, setBanner] = useState("");
    const snapshots = useRef(0);
    const selectedNode: WorkflowNode | undefined = undefined;

    const api = useCanvasNodeMutations({
      workflow: doc,
      readOnly: false,
      selectedNodeId,
      selectedNode,
      menuAnchorNodeId: anchor,
      menuPosition,
      composerNodeId: null,
      detailNodeId: null,
      richTextNodeId: null,
      editingTextNodeId: null,
      setWorkflow: setDoc,
      setSelectedNodeId,
      setSelectedEdgeId: () => {},
      setComposerNodeId: () => {},
      setDetailNodeId: () => {},
      setRichTextNodeId: () => {},
      setEditingTextNodeId: () => {},
      setMenuOpen,
      setMenuAnchorNodeId,
      setMenuPosition,
      setConnectionDraft,
      setBanner,
      pushCanvasSnapshot: () => { snapshots.current += 1; },
      findFallbackSelectedNodeId: (next: WorkflowDocument) => next.nodes.at(-1)?.id ?? null,
    });

    useEffect(() => {
      state.api = api;
      state.workflow = doc;
      state.selectedNodeId = selectedNodeId;
      state.menuOpen = menuOpen;
      state.menuAnchorNodeId = menuAnchorNodeId;
      state.menuPosition = menuPosition;
      state.connectionDraft = connectionDraft;
      state.banner = banner;
      state.snapshots = snapshots.current;
    });

    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness initial={workflow} anchor={null} />));
  state.setAnchor = (next: WorkflowNodeId | null) => { act(() => root.render(<Harness initial={state.workflow} anchor={next} />)); };
  hosts.push({ host, root });
  return state;
}

const nodeByTitle = (state: { workflow: WorkflowDocument }, title: string) =>
  state.workflow.nodes.find((node) => node.title === title);

// ---------- insertNode ----------

test("insertNode 插入节点、选中、关菜单并清草稿", () => {
  const { workflow } = seed("text");
  const state = mount(workflow);
  act(() => { state.api!.insertNode("image"); });
  assert.equal(state.workflow.nodes.length, 2);
  assert.equal(state.snapshots, 1, "应推一条撤销快照");
  assert.ok(state.selectedNodeId, "新节点应被选中");
  assert.equal(state.menuOpen, false, "插入后应关闭菜单");
  assert.equal(state.menuAnchorNodeId, null);
  assert.equal(state.menuPosition, null);
  assert.equal(state.connectionDraft, null, "应清掉连线草稿");
  assert.match(state.banner, /已插入/);
});

test("insertNode 有锚点时横幅写明来源节点", () => {
  const { workflow, ids } = seed("text");
  const state = mount(workflow);
  state.setAnchor(ids[0]!);
  act(() => { state.api!.insertNode("image"); });
  const anchorTitle = workflow.nodes[0]!.title;
  assert.match(state.banner, new RegExp(`已从 ${anchorTitle} 插入`));
});

// ---------- duplicateNodes ----------

test("duplicateNodes 空集合是 no-op（不推快照、不报横幅）", () => {
  const { workflow } = seed("text");
  const state = mount(workflow);
  act(() => { state.api!.duplicateNodes([]); });
  assert.equal(state.snapshots, 0);
  assert.equal(state.banner, "");
  assert.equal(state.workflow.nodes.length, 1);
});

test("duplicateNodes 复制并选中新节点，文案区分单个/多个", () => {
  const { workflow, ids } = seed("text", "image");
  const state = mount(workflow);
  act(() => { state.api!.duplicateNodes([ids[0]!]); });
  assert.equal(state.workflow.nodes.length, 3);
  assert.equal(state.banner, "已复制节点。");
  const firstCloneId = state.selectedNodeId;
  assert.ok(firstCloneId && !ids.includes(firstCloneId), "应选中新克隆节点");

  act(() => { state.api!.duplicateNodes([ids[0]!, ids[1]!]); });
  assert.equal(state.workflow.nodes.length, 5);
  assert.equal(state.banner, "已复制 2 个节点。");
});

test("duplicateNodes 重复 id 去重后只复制一次", () => {
  const { workflow, ids } = seed("text");
  const state = mount(workflow);
  act(() => { state.api!.duplicateNodes([ids[0]!, ids[0]!]); });
  assert.equal(state.workflow.nodes.length, 2, "同一 id 传两次只应复制一个");
});

// ---------- deleteNodeById ----------

test("deleteNodeById 删除节点并写横幅；选中项被删时回退选中", () => {
  const { workflow, ids } = seed("text", "image");
  const state = mount(workflow);
  act(() => { state.api!.duplicateNodes([ids[0]!]); }); // 制造选中态
  const selected = state.selectedNodeId!;
  const title = state.workflow.nodes.find((node) => node.id === selected)!.title;
  act(() => { state.api!.deleteNodeById(selected); });
  assert.equal(state.workflow.nodes.some((node) => node.id === selected), false);
  assert.match(state.banner, new RegExp(`已删除节点 ${title}`));
  assert.notEqual(state.selectedNodeId, selected, "删除选中节点后应回退选中");
});

// ---------- arrangeSelectedNodes ----------

test("arrangeSelectedNodes 少于 2 个是 no-op", () => {
  const { workflow, ids } = seed("text");
  const state = mount(workflow);
  act(() => { state.api!.arrangeSelectedNodes([ids[0]!]); });
  assert.equal(state.snapshots, 0);
  assert.equal(state.banner, "");
});

test("arrangeSelectedNodes 左对齐成一列且纵向按原顺序排开", () => {
  const { workflow, ids } = seed("text", "image", "video");
  const state = mount(workflow);
  const before = new Map(state.workflow.nodes.map((node) => [node.id, { ...node.box }]));
  act(() => { state.api!.arrangeSelectedNodes(ids); });
  const arranged = ids.map((id) => state.workflow.nodes.find((node) => node.id === id)!);
  const xs = new Set(arranged.map((node) => node.box.x));
  assert.equal(xs.size, 1, "应左对齐到同一 x");
  assert.match(state.banner, /已排列 3 个节点/);
  const ys = arranged.map((node) => node.box.y);
  assert.deepEqual([...ys].sort((a, b) => a - b), ys, "y 应自上而下递增");
  // 未选中节点不应被移动
  const untouched = state.workflow.nodes.filter((node) => !ids.includes(node.id));
  for (const node of untouched) assert.deepEqual(node.box, before.get(node.id));
});

// ---------- 分组 ----------

test("groupSelectedNodes 少于 2 个是 no-op；≥2 建组并写横幅", () => {
  const { workflow, ids } = seed("text", "image");
  const state = mount(workflow);
  act(() => { state.api!.groupSelectedNodes([ids[0]!]); });
  assert.equal((state.workflow.groups ?? []).length, 0);

  act(() => { state.api!.groupSelectedNodes(ids); });
  const groups = state.workflow.groups ?? [];
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0]!.nodeIds, ids);
  assert.match(state.banner, /已创建 分组 1（2 个节点）/);
});

test("toggleGroupSelection：选中恰为单组全员时解散，否则成组", () => {
  const { workflow, ids } = seed("text", "image", "video");
  const state = mount(workflow);
  act(() => { state.api!.groupSelectedNodes([ids[0]!, ids[1]!]); });
  assert.equal((state.workflow.groups ?? []).length, 1);

  // 恰为单组全员 → 解散
  act(() => { state.api!.toggleGroupSelection([ids[0]!, ids[1]!]); });
  assert.equal((state.workflow.groups ?? []).length, 0);
  assert.match(state.banner, /已解散/);

  // 非整组 → 成组
  act(() => { state.api!.toggleGroupSelection([ids[1]!, ids[2]!]); });
  assert.equal((state.workflow.groups ?? []).length, 1);
});

test("groupSelectedNodes 写入 storyboard/reference kind；分镜组记录位置顺序", () => {
  const { workflow, ids } = seed("text", "image", "video");
  const positioned = {
    ...workflow,
    nodes: workflow.nodes.map((node, index) => ({
      ...node,
      box: { ...node.box, x: index === 0 ? 400 : index === 1 ? 0 : 200, y: index === 2 ? 0 : 100 },
    })),
  };
  const state = mount(positioned);
  act(() => { state.api!.groupSelectedNodes(ids, "storyboard"); });
  const storyboard = (state.workflow.groups ?? [])[0]!;
  assert.equal(storyboard.kind, "storyboard");
  assert.deepEqual(storyboard.order, [ids[1], ids[2], ids[0]], "按 x、同列按 y 排序");

  act(() => { state.api!.groupSelectedNodes(ids, "reference"); });
  assert.equal((state.workflow.groups ?? [])[0]!.kind, "reference");
});

test("insertNode 文件夹选项写入 frame content.data.folder", () => {
  const { workflow } = seed("text");
  const state = mount(workflow);
  act(() => { state.api!.insertNode("frame", { folder: true }); });
  const folder = state.workflow.nodes.at(-1)!;
  assert.equal(folder.kind, "frame");
  assert.equal((folder.content as { data?: Record<string, unknown> }).data?.folder, true);
  assert.match(state.banner, /文件夹/);
});

test("batchConnectSelectedNodes 一次快照写回，横幅报告成功/跳过条数", () => {
  const { workflow, ids } = seed("text", "image", "video");
  const positioned = {
    ...workflow,
    nodes: workflow.nodes.map((node, index) => ({
      ...node,
      box: { ...node.box, x: index * 200, y: 0 },
    })),
  };
  const state = mount(positioned);
  act(() => { state.api!.batchConnectSelectedNodes(ids); });
  assert.equal(state.workflow.edges.length, 2);
  assert.equal(state.snapshots, 1, "整批连接只推一条撤销快照");
  assert.match(state.banner, /已连接 2 条，跳过 0 条/);
});

test("组管理：折叠/展开、解散、改名，空标题改名是 no-op", () => {
  const { workflow, ids } = seed("text", "image");
  const state = mount(workflow);
  act(() => { state.api!.groupSelectedNodes(ids); });
  const groupId = (state.workflow.groups ?? [])[0]!.id;

  act(() => { state.api!.setGroupCollapsedById(groupId, true); });
  assert.equal((state.workflow.groups ?? [])[0]!.collapsed, true);
  assert.match(state.banner, /已折叠/);
  act(() => { state.api!.setGroupCollapsedById(groupId, false); });
  assert.equal((state.workflow.groups ?? [])[0]!.collapsed, false);
  assert.match(state.banner, /已展开/);

  const beforeRename = state.banner;
  act(() => { state.api!.renameGroupById(groupId, "   "); });
  assert.equal(state.banner, beforeRename, "空标题改名不应生效");
  act(() => { state.api!.renameGroupById(groupId, "雨夜组"); });
  assert.equal((state.workflow.groups ?? [])[0]!.title, "雨夜组");

  act(() => { state.api!.dissolveGroupById(groupId); });
  assert.equal((state.workflow.groups ?? []).length, 0);
  assert.equal(state.workflow.nodes.length, 2, "解散分组后节点应保留");
});

void nodeByTitle;
void vi;
