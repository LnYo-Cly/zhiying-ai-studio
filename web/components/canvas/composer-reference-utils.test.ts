import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { describe, expect, test } from "vitest";
import { getIncomingComposerReferences, remapComposerReferenceSlots } from "./composer-reference-utils";

describe("Composer incoming references", () => {
  test("keeps edge order as stable ordinals and resolves video slots", () => {
    let workflow = createEmptyWorkflow();
    const image = addWorkflowNode(workflow, "image", { x: 0, y: 0 });
    workflow = image.workflow;
    const imageTwo = addWorkflowNode(workflow, "image", { x: 0, y: 420 });
    workflow = imageTwo.workflow;
    const video = addWorkflowNode(workflow, "video", { x: 500, y: 0 });
    workflow = video.workflow;
    workflow = connectWorkflowNodes(workflow, image.nodeId!, video.nodeId!).workflow;
    workflow = connectWorkflowNodes(workflow, imageTwo.nodeId!, video.nodeId!).workflow;

    const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
    const references = remapComposerReferenceSlots(
      getIncomingComposerReferences(video.workflow.nodes.find((node) => node.id === video.nodeId!)!, workflow.edges, nodes),
      "video",
      "first-last-frame",
    );
    expect(references.map((reference) => [reference.ordinal, reference.slot])).toEqual([[1, "first-frame"], [2, "last-frame"]]);
    expect(references.every((reference) => reference.edgeId?.startsWith("edge_") && reference.sourceNodeId)).toBe(true);
  });

  test("keeps the remaining badge ordinal stable after another reference is removed", () => {
    let workflow = createEmptyWorkflow();
    const first = addWorkflowNode(workflow, "image", { x: 0, y: 0 });
    workflow = first.workflow;
    const second = addWorkflowNode(workflow, "image", { x: 0, y: 420 });
    workflow = second.workflow;
    const video = addWorkflowNode(workflow, "video", { x: 500, y: 0 });
    workflow = video.workflow;
    workflow = connectWorkflowNodes(workflow, first.nodeId!, video.nodeId!).workflow;
    workflow = connectWorkflowNodes(workflow, second.nodeId!, video.nodeId!).workflow;
    workflow = { ...workflow, edges: workflow.edges.slice(1) };

    const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
    const references = getIncomingComposerReferences(video.workflow.nodes.find((node) => node.id === video.nodeId!)!, workflow.edges, nodes);
    expect(references.map((reference) => reference.ordinal)).toEqual([2]);
  });
});
