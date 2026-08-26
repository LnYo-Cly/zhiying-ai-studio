import {
  WORKFLOW_SCHEMA_VERSION,
  buildEdge,
  createNodeFromTemplate,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";

/** 千节点压测夹具：N 节点 + M 边（script/image 混合），40 列网格铺开。
 * 专供性能测试（DOM 计数 / 视口裁剪 / 索引查找断言）使用，非业务代码。 */
export function genThousandNodeWorkflow(nodeCount = 1000, edgeCount = 1000): WorkflowDocument {
  const nodes: WorkflowNode[] = [];
  for (let index = 0; index < nodeCount; index += 1) {
    const column = index % 40;
    const row = Math.floor(index / 40);
    nodes.push(createNodeFromTemplate(index % 4 === 3 ? "image" : "script", { x: column * 340, y: row * 300 }, { title: `节点 ${index}` }, `node_perf_${index}` as WorkflowNodeId));
  }
  const edges = [];
  for (let index = 0; index < edgeCount; index += 1) {
    const source = nodes[index % nodeCount];
    // 真实工作流以短链为主（i → i+1..i+4），掺 5% 长程边覆盖「长边横穿视口」路径。
    const target = index % 20 === 0
      ? nodes[(index * 7 + 13) % nodeCount]
      : nodes[(index + 1 + (index % 4)) % nodeCount];
    if (source.id === target.id) continue;
    edges.push(buildEdge(source.id, target.id, "reference", "参考", "perf fixture"));
  }
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: "perf-fixture",
    title: "千节点压测",
    prompt: "",
    updatedAt: new Date().toISOString(),
    nodes,
    edges,
    textNodeSequence: 0,
  };
}
