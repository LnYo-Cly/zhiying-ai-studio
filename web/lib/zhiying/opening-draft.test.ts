import assert from "node:assert/strict";
import { test } from "vitest";

import { parseCanvasLaunchParams } from "./launch-params";
import { buildOpeningDraft, formatOpeningAgentNote } from "./opening-draft";
import { WORKFLOW_SCHEMA_VERSION } from "./workflow-model";
import { WORLD_BOOK_SCHEMA_VERSION } from "./worldbook-model";

test("buildOpeningDraft lays editable B1-b graph from prompt", () => {
  const launch = parseCanvasLaunchParams({
    prompt: "雨夜天台，女调查员发现旧钥匙",
    model: "kling",
    ratio: "9:16",
    duration: "5",
    projectId: "proj_opening_1",
  });

  const draft = buildOpeningDraft(launch);
  const kinds = draft.workflow.nodes.map((node) => node.kind).sort();
  const imageRoles = draft.workflow.nodes
    .filter((node) => node.kind === "image")
    .map((node) => node.config.frameRole)
    .sort();

  assert.equal(draft.workflow.schemaVersion, WORKFLOW_SCHEMA_VERSION);
  assert.equal(draft.workflow.projectId, "proj_opening_1");
  assert.equal(draft.workflow.prompt, launch.prompt);
  assert.deepEqual(kinds, ["character", "end", "image", "image", "scene", "script", "script", "start", "video"].sort());
  assert.deepEqual(imageRoles, ["first", "last"]);
  assert.equal(draft.workflow.edges.length, 12);

  const shot = draft.workflow.nodes.find((node) => node.kind === "script" && node.title.includes("分镜"));
  const script = draft.workflow.nodes.find((node) => node.kind === "script");
  assert.equal(shot?.config.modelPreference, "kling");
  assert.equal(shot?.config.ratio, "9:16");
  assert.equal(shot?.config.targetSeconds, 5);
  assert.equal(script?.config.modelPreference, "kling");
  assert.equal(script?.config.ratio, "9:16");

  assert.equal(draft.worldbook.schemaVersion, WORLD_BOOK_SCHEMA_VERSION);
  assert.equal(draft.worldbook.projectId, "proj_opening_1");
  assert.ok(draft.worldbook.entries.some((entry) => entry.kind === "character"));
  assert.ok(draft.worldbook.entries.some((entry) => entry.kind === "scene"));
  assert.ok(!draft.worldbook.entries.some((entry) => entry.title === "林澈"));
  assert.match(draft.agentNote, /可编辑初稿/);
  assert.match(formatOpeningAgentNote(launch), /kling/);
});

test("buildOpeningDraft rejects empty prompt", () => {
  const launch = parseCanvasLaunchParams({});
  assert.equal(launch.hasPrompt, false);
  assert.throws(() => buildOpeningDraft(launch), /non-empty prompt/);
});

test("buildOpeningDraft is stable for the same launch", () => {
  const launch = parseCanvasLaunchParams({
    prompt: "少年在旧车站等一封信",
    model: "seedance",
    ratio: "16:9",
    duration: "10",
  });
  const a = buildOpeningDraft(launch);
  const b = buildOpeningDraft(launch);
  assert.equal(a.workflow.projectId, b.workflow.projectId);
  assert.deepEqual(
    a.workflow.nodes.map((node) => node.id),
    b.workflow.nodes.map((node) => node.id),
  );
  assert.deepEqual(
    a.workflow.edges.map((edge) => edge.id),
    b.workflow.edges.map((edge) => edge.id),
  );
});
