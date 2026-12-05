import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { parsePortableWorkflow } from "./workflow-portable-io";

const EXAMPLES_DIR = resolve(process.cwd(), "..", "docs", "examples");

describe("docs/examples/*.zhiying.json portable workflow bundles", () => {
  const files = readdirSync(EXAMPLES_DIR).filter((name) => name.endsWith(".zhiying.json")).sort();

  test("ships at least two curated .zhiying.json example bundles", () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  test.each(files)("%s parses cleanly via parsePortableWorkflow", (filename) => {
    const raw = readFileSync(join(EXAMPLES_DIR, filename), "utf8");
    const parsed = parsePortableWorkflow(raw, "proj_example_verify");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.sourceFormat).toBe("bundle");
    expect(parsed.workflow.projectId).toBe("proj_example_verify");
    expect(parsed.workflow.nodes.length).toBeGreaterThanOrEqual(3);
    expect(parsed.workflow.edges.length).toBeGreaterThanOrEqual(2);
    expect(parsed.worldbook?.projectId).toBe("proj_example_verify");
    expect(parsed.workflow.nodes.every((node) => node.status !== "generating")).toBe(true);
  });
});
