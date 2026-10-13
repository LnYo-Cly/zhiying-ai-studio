import assert from "node:assert/strict";
import { test } from "vitest";

import { createSeedWorkflow } from "./workflow-model";
import {
  formatLaunchBanner,
  parseCanvasLaunchParams,
  stampLaunchParamsOnWorkflow,
} from "./launch-params";

test("parseCanvasLaunchParams normalizes defaults and known values", () => {
  const empty = parseCanvasLaunchParams({});
  assert.equal(empty.prompt, "");
  assert.equal(empty.model, "auto");
  assert.equal(empty.ratio, "9:16");
  assert.equal(empty.duration, "auto");
  assert.equal(empty.projectId, null);
  assert.equal(empty.hasPrompt, false);
  assert.equal(empty.forceNew, false);

  const forceNew = parseCanvasLaunchParams({ new: "1" });
  assert.equal(forceNew.forceNew, true);

  const full = parseCanvasLaunchParams({
    prompt: "  rain night  ",
    model: "Agnes",
    ratio: "16:9",
    duration: "5s",
    projectId: "proj_1",
  });
  assert.equal(full.prompt, "rain night");
  assert.equal(full.model, "agnes");
  assert.equal(full.ratio, "16:9");
  assert.equal(full.duration, "5");
  assert.equal(full.projectId, "proj_1");
  assert.equal(full.hasPrompt, true);
  assert.equal(formatLaunchBanner(full), "启动参数 · agnes · 16:9 · 约 5s");
});

test("stampLaunchParamsOnWorkflow writes shot/script config without schema break", () => {
  const launch = parseCanvasLaunchParams({
    prompt: "seed",
    model: "agnes",
    ratio: "1:1",
    duration: "10",
  });
  const stamped = stampLaunchParamsOnWorkflow(createSeedWorkflow(launch.prompt), launch);
  const script = stamped.nodes.find((node) => node.kind === "script");
  const shot = stamped.nodes.find((node) => node.kind === "script");
  assert.equal(shot?.config.modelPreference, "agnes");
  assert.equal(shot?.config.ratio, "1:1");
  assert.equal(shot?.config.targetSeconds, 10);
  assert.equal(script?.config.modelPreference, "agnes");
  assert.equal(script?.config.ratio, "1:1");
});

