import { describe, expect, it } from "vitest";
import { genThousandNodeWorkflow } from "./canvas-perf-fixture";
import { parseWorkflow, serializeWorkflow } from "@/lib/zhiying/workflow-persistence";

describe("genThousandNodeWorkflow", () => {
  it("生成的夹具序列化后可被 parseWorkflow 回读", () => {
    const workflow = genThousandNodeWorkflow();
    expect(workflow.nodes).toHaveLength(1000);
    const serialized = serializeWorkflow(workflow);
    console.log("fixture serialized bytes:", Buffer.byteLength(serialized, "utf8"));
    const parsed = parseWorkflow(serialized);
    expect(parsed?.projectId).toBe("perf-fixture");
    expect(parsed?.nodes).toHaveLength(1000);
  });
});
