/**
 * 节点能力注册表测试（H）：覆盖完整性、派生面一致性、合法矩阵快照与
 * 已持久化边的无效判定。
 */
import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  buildEdge,
  connectWorkflowNodes,
  countNodeInputs,
  createEmptyWorkflow,
  CREATABLE_NODE_KINDS,
  getConnectionBlockReason,
  getPersistedEdgeInvalidReason,
  getWorkflowNodeTemplate,
  isCreatableNodeKind,
  NODE_CAPABILITIES,
  nodeAcceptsInput,
  nodeCapability,
  nodeProducesOutput,
  RETIRED_NODE_KINDS,
  WORKFLOW_NODE_KINDS,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";

test("注册表覆盖全部白名单 kind，且不收纳退役 kind", () => {
  assert.deepEqual(
    Object.keys(NODE_CAPABILITIES).sort(),
    [...WORKFLOW_NODE_KINDS].sort(),
  );
  for (const kind of RETIRED_NODE_KINDS) {
    assert.equal(nodeCapability(kind), null, `退役 kind ${kind} 不得有注册项`);
  }
});

test("每个注册项字段完整：maxInputs 有具体上限，composer/generationMode 一致", () => {
  for (const [kind, cap] of Object.entries(NODE_CAPABILITIES)) {
    assert.ok(Number.isFinite(cap.maxInputs) && cap.maxInputs >= 0, `${kind} maxInputs`);
    assert.equal(cap.accepts.length > 0, cap.maxInputs > 0, `${kind} accepts/maxInputs 一致`);
    if (cap.maxInputs === 0) assert.equal(cap.accepts.length, 0, `${kind} 零输入时 accepts 为空`);
    // 形状自洽：产出 / 消费 / 挂 composer / 纯容器（frame）四者至少居一。
    assert.ok(
      cap.produces !== null || cap.accepts.length > 0 || cap.maxInputs === 0 || cap.composer !== null,
      `${kind} 形状自洽`,
    );
  }
});

// canvas-shared-foundation：14 个新 kind 必须三处同步，缺一即为不可渲染死类型。
test("新增 14 kind 同步：白名单 + 能力行 + nodeKindMeta + 模板齐全", async () => {
  const { nodeKindMeta } = await import("@/components/create/canvas/canvas-types");
  const NEW_KINDS = [
    "art-critique", "batch-table", "chart", "colorgrade", "compare", "config", "drawing",
    "frame", "html", "markdown", "media-conversion", "panorama", "skill", "svg",
  ] as const;
  for (const kind of NEW_KINDS) {
    assert.ok(WORKFLOW_NODE_KINDS.includes(kind), `${kind} 缺白名单`);
    assert.ok(NODE_CAPABILITIES[kind], `${kind} 缺能力行`);
    assert.ok(nodeKindMeta[kind]?.label && nodeKindMeta[kind]?.icon, `${kind} 缺 nodeKindMeta`);
    assert.ok(getWorkflowNodeTemplate(kind), `${kind} 缺模板`);
  }
  // 规格表钉死：skill 是唯一 creatable:false 的新 kind（技能库插入，不进菜单/词汇表）。
  assert.equal(NODE_CAPABILITIES.skill.creatable, false);
  assert.equal(NODE_CAPABILITIES.frame.produces, null, "frame 是容器不产出素材");
  assert.equal(NODE_CAPABILITIES.colorgrade.produces, "image", "colorgrade 必须产出真实图片");
});

test("creatable ⇒ 模板存在；agent 可建集合 = creatable 集合", async () => {
  const { agentNodeKinds } = await import("./agent-operation-model");
  for (const kind of WORKFLOW_NODE_KINDS) {
    if (NODE_CAPABILITIES[kind].creatable) {
      assert.ok(getWorkflowNodeTemplate(kind), `creatable kind ${kind} 必须有模板`);
    }
  }
  assert.deepEqual([...agentNodeKinds()].sort(), [...CREATABLE_NODE_KINDS].sort());
  assert.ok(isCreatableNodeKind("image") && isCreatableNodeKind("script") && !isCreatableNodeKind("scene") && !isCreatableNodeKind("shot"));
});

test("派生矩阵快照：canConnect 通过 connectWorkflowNodes 验证", () => {
  // 矩阵断言：produces ∈ accepts 的 kind 对可连，其余拒连。
  const legalPairs: [WorkflowNodeKind, WorkflowNodeKind][] = [
    ["text", "text"], ["text", "image"], ["text", "video"], ["text", "audio"], ["text", "script"], ["text", "character"], ["text", "scene"], ["text", "director"], ["text", "smart-clip"],
    ["image", "text"], ["image", "image"], ["image", "video"], ["image", "script"], ["image", "character"], ["image", "scene"], ["image", "director"], ["image", "smart-clip"],
    ["video", "text"], ["video", "video"], ["video", "smart-clip"],
    ["audio", "video"], ["audio", "audio"], ["audio", "smart-clip"],
    ["script", "text"], ["script", "image"], ["script", "video"], ["script", "audio"], ["script", "script"], ["script", "character"], ["script", "scene"], ["script", "director"], ["script", "smart-clip"],
    ["character", "text"], ["character", "image"], ["character", "video"], ["character", "script"], ["character", "character"], ["character", "scene"], ["character", "director"], ["character", "smart-clip"],
    ["scene", "text"], ["scene", "image"], ["scene", "video"], ["scene", "script"], ["scene", "character"], ["scene", "scene"], ["scene", "director"], ["scene", "smart-clip"],
    ["director", "text"], ["director", "image"], ["director", "video"], ["director", "script"], ["director", "character"], ["director", "scene"], ["director", "director"], ["director", "smart-clip"],
    ["smart-clip", "video"],
    // 新 kind 代表性合法对（规格表 produces→accepts）。
    ["image", "colorgrade"], ["colorgrade", "image"], ["colorgrade", "video"],
    ["image", "compare"], ["image", "panorama"], ["image", "art-critique"],
    ["image", "media-conversion"], ["video", "media-conversion"], ["media-conversion", "image"],
    ["text", "chart"], ["text", "markdown"], ["markdown", "image"], ["svg", "text"], ["html", "text"],
    ["drawing", "image"], ["drawing", "video"], ["text", "drawing"], ["image", "drawing"],
    ["text", "config"], ["image", "config"], ["video", "config"], ["audio", "config"],
    ["text", "batch-table"], ["image", "batch-table"], ["skill", "text"], ["text", "skill"],
  ];
  for (const [sourceKind, targetKind] of legalPairs) {
    let workflow = createEmptyWorkflow();
    const source = addWorkflowNode(workflow, sourceKind, { x: 0, y: 0 });
    workflow = source.workflow;
    const target = addWorkflowNode(workflow, targetKind, { x: 400, y: 0 });
    workflow = target.workflow;
    assert.ok(
      connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!).edgeId,
      `${sourceKind} → ${targetKind} 应可连`,
    );
  }
  const illegalPairs: [WorkflowNodeKind, WorkflowNodeKind][] = [
    // 类型不合：video/audio/timeline 输出不喂档案锚点与脚本
    ["video", "character"], ["video", "scene"], ["video", "script"], ["video", "director"],
    ["audio", "character"], ["audio", "scene"], ["audio", "script"], ["audio", "director"], ["audio", "image"],
    // 连线约束：image 不收 video，audio 不收 image/video（含产 image 的角色/场景/导演卡），text 不收 audio。
    ["video", "image"], ["image", "audio"], ["video", "audio"],
    ["character", "audio"], ["scene", "audio"], ["director", "audio"], ["audio", "text"],
    ["smart-clip", "text"], ["smart-clip", "image"], ["smart-clip", "audio"], ["smart-clip", "script"],
    ["smart-clip", "character"], ["smart-clip", "scene"], ["smart-clip", "director"], ["smart-clip", "smart-clip"],
    // 新 kind 拒连：frame 容器不接受任何输入；produces:null 的查看/分析/配置型不能当源。
    ["text", "frame"], ["image", "frame"], ["frame", "text"],
    ["panorama", "image"], ["compare", "image"], ["chart", "text"], ["config", "text"],
    ["batch-table", "text"], ["art-critique", "image"],
    // 类型不合：video/audio 不喂查看型与调色，text 不进 colorgrade/compare/panorama。
    ["video", "colorgrade"], ["audio", "colorgrade"], ["text", "colorgrade"],
    ["text", "compare"], ["text", "panorama"], ["text", "art-critique"],
    ["video", "chart"], ["audio", "markdown"], ["video", "svg"], ["audio", "html"],
  ];
  for (const [sourceKind, targetKind] of illegalPairs) {
    let workflow = createEmptyWorkflow();
    const source = addWorkflowNode(workflow, sourceKind, { x: 0, y: 0 });
    workflow = source.workflow;
    const target = addWorkflowNode(workflow, targetKind, { x: 400, y: 0 });
    workflow = target.workflow;
    assert.equal(
      connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!).edgeId,
      undefined,
      `${sourceKind} → ${targetKind} 应被拒`,
    );
  }
});

test("端口显示由能力派生：双端口/仅输入/无端口按能力表，退役 kind 无端口", () => {
  // 现有 9 kind 维持双端口；新增 kind 按规格表：产出+接受面 → 双端口；
  // 查看/分析/配置型只进不出（produces:null）；frame 容器无端口。
  const dualPortKinds: WorkflowNodeKind[] = [
    "character", "scene", "director", "image", "video", "script", "text", "audio", "smart-clip",
    "drawing", "markdown", "svg", "html", "colorgrade", "media-conversion", "skill",
  ];
  const inputOnlyKinds: WorkflowNodeKind[] = [
    "panorama", "compare", "chart", "batch-table", "config", "art-critique",
  ];
  for (const kind of dualPortKinds) {
    assert.equal(nodeAcceptsInput(kind), true, `${kind} 应有输入口`);
    assert.equal(nodeProducesOutput(kind), true, `${kind} 应有输出口`);
  }
  for (const kind of inputOnlyKinds) {
    assert.equal(nodeAcceptsInput(kind), true, `${kind} 应有输入口`);
    assert.equal(nodeProducesOutput(kind), false, `${kind} 不产出素材，无输出口`);
  }
  assert.equal(nodeAcceptsInput("frame"), false, "frame 容器无输入口");
  assert.equal(nodeProducesOutput("frame"), false, "frame 容器无输出口");
  for (const kind of RETIRED_NODE_KINDS) {
    assert.equal(nodeAcceptsInput(kind), false, `${kind} 无输入口`);
    assert.equal(nodeProducesOutput(kind), false, `${kind} 无输出口`);
  }
});

test("maxInputs 上限：目标入边打满后拒绝新连线并给出原因", () => {
  let workflow = createEmptyWorkflow();
  const target = addWorkflowNode(workflow, "text", { x: 400, y: 0 });
  workflow = target.workflow;
  for (let i = 0; i < 4; i += 1) {
    const source = addWorkflowNode(workflow, "image", { x: 0, y: i * 200 });
    workflow = source.workflow;
    const wired = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
    workflow = wired.workflow;
    assert.ok(wired.edgeId, `第 ${i + 1} 条入边应可连`);
  }
  const extra = addWorkflowNode(workflow, "image", { x: 0, y: 1000 });
  workflow = extra.workflow;
  assert.equal(countNodeInputs(workflow, target.nodeId!), 4);
  assert.equal(connectWorkflowNodes(workflow, extra.nodeId!, target.nodeId!).edgeId, undefined);
  assert.equal(getConnectionBlockReason(workflow, extra.nodeId!, target.nodeId!), "目标节点输入已满。");
});

test("getConnectionBlockReason 覆盖自连/停用/类型不合/重复", () => {
  let workflow = createEmptyWorkflow();
  const textA = addWorkflowNode(workflow, "text", { x: 0, y: 0 });
  workflow = textA.workflow;
  const charA = addWorkflowNode(workflow, "character", { x: 400, y: 0 });
  workflow = charA.workflow;
  const videoA = addWorkflowNode(workflow, "video", { x: 0, y: 400 });
  workflow = videoA.workflow;
  const imgA = addWorkflowNode(workflow, "image", { x: 0, y: 800 });
  workflow = imgA.workflow;
  assert.equal(getConnectionBlockReason(workflow, textA.nodeId!, textA.nodeId!), "同一个节点不能自连。");
  assert.equal(getConnectionBlockReason(workflow, videoA.nodeId!, charA.nodeId!), "目标节点不接受该类型输出。");
  const wired = connectWorkflowNodes(workflow, textA.nodeId!, imgA.nodeId!);
  workflow = wired.workflow;
  assert.equal(getConnectionBlockReason(workflow, textA.nodeId!, imgA.nodeId!), "这两个节点已经连接。");
});

test("getConnectionBlockReason 对退役端点给出停用原因", () => {
  let workflow = createEmptyWorkflow();
  const textA = addWorkflowNode(workflow, "text", { x: 0, y: 0 });
  workflow = textA.workflow;
  const shotNode = { ...textA.workflow.nodes[0]!, id: "node_retired_shot" as const, kind: "shot" as const };
  workflow = { ...workflow, nodes: [...workflow.nodes, shotNode] };
  assert.equal(getConnectionBlockReason(workflow, textA.nodeId!, shotNode.id), "已停用节点不可连线。");
});

test("已持久化的不合规边被标记而非删除：退役端点/类型不合/超限", () => {
  let workflow = createEmptyWorkflow();
  const charA = addWorkflowNode(workflow, "character", { x: 0, y: 0 });
  workflow = charA.workflow;
  const charB = addWorkflowNode(workflow, "character", { x: 400, y: 0 });
  workflow = charB.workflow;
  const textA = addWorkflowNode(workflow, "text", { x: 0, y: 400 });
  workflow = textA.workflow;
  const videoA = addWorkflowNode(workflow, "video", { x: 800, y: 0 });
  workflow = videoA.workflow;
  // 历史遗留边直接 buildEdge 注入（绕过 connectWorkflowNodes 的新校验）：
  const legacy = buildEdge(videoA.nodeId!, charB.nodeId!, "reference", "旧边", "video→character 类型不合");
  const videoToScript = buildEdge(charA.nodeId!, textA.nodeId!, "reference", "旧边", "character→text 合法");
  workflow = { ...workflow, edges: [...workflow.edges, legacy, videoToScript] };
  const nodesById = new Map(workflow.nodes.map((node) => [node.id, node]));
  assert.equal(getPersistedEdgeInvalidReason(nodesById, workflow.edges, legacy), "该连线类型组合已不受支持。");
  assert.equal(getPersistedEdgeInvalidReason(nodesById, workflow.edges, videoToScript), null);
});
