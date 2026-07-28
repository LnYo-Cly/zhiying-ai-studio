import assert from "node:assert/strict";
import { test } from "vitest";

import { createSeedWorkflow, parseWorkflow, serializeWorkflow } from "./workflow-model";

test("workflow routes survive serialization and reject malformed iframe payloads", () => {
  const workflow = createSeedWorkflow("route persistence");
  const director = workflow.nodes.find((node) => node.kind === "director");
  assert.ok(director);

  const route = {
    id: "route-1",
    characterId: "char_default_a",
    interpolationType: "linear" as const,
    loop: true,
    duration: 4,
    snapToGround: true,
    points: [
      { id: "p1", position: [0, 0, 0] as [number, number, number], timestamp: 0 },
      { id: "p2", position: [2, 0, 0] as [number, number, number], timestamp: 0.2, poseId: "walk" },
      { id: "p3", position: [4, 0, 0] as [number, number, number], timestamp: 0.7 },
    ],
  };
  const routed = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === director.id ? { ...node, directorRoute: route } : node),
  };

  const restored = parseWorkflow(serializeWorkflow(routed));
  assert.deepEqual(restored?.nodes.find((node) => node.id === director.id)?.directorRoute, route);

  const malformed = {
    ...routed,
    nodes: routed.nodes.map((node) => node.id === director.id
      ? { ...node, directorRoute: { ...route, duration: 0 } }
      : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(malformed)), null);
});
