import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { rehydrateWorkflowMedia, sanitizeWorkflowMediaForPersist, toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { patchNodeMedia } from "@/components/create/hooks/canvas-node-media-actions";

vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn(async (path: string) => {
    if (path.includes("/assets/ast_1")) return { deliveryUrl: "https://cdn.example/fresh.png" };
    if (path.includes("/assets/ast_2")) return { deliveryUrl: "https://cdn.example/fresh-two.png" };
    throw new Error("missing");
  }),
}));

describe("toBrowserAssetUrl", () => {
  test("proxies api-relative urls and passes absolute urls through", () => {
    expect(toBrowserAssetUrl("/api/v1/projects/p/assets/a/files/f/content?expires=1")).toBe("/api/backend/api/v1/projects/p/assets/a/files/f/content?expires=1");
    expect(toBrowserAssetUrl("/api/backend/api/v1/x")).toBe("/api/backend/api/v1/x");
    expect(toBrowserAssetUrl("https://cdn.example/f.png")).toBe("https://cdn.example/f.png");
    expect(toBrowserAssetUrl("blob:http://localhost/abc")).toBe("blob:http://localhost/abc");
  });

  test("returns empty for storage:// uris that browsers cannot load", () => {
    expect(toBrowserAssetUrl("storage://projects/p/assets/a/preview/f.png")).toBe("");
  });
});

describe("sanitizeWorkflowMediaForPersist", () => {
  test("strips blob urls but keeps assetIds", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const dirty = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((item) =>
        item.id === node.id
          ? patchNodeMedia(item, "image", "blob:http://localhost/abc", { assetIds: ["ast_1"], status: "success" })
          : item,
      ),
    };
    const next = sanitizeWorkflowMediaForPersist(dirty);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.content?.kind).toBe("image");
    if (out.content?.kind === "image") {
      expect(out.content.url).toBeUndefined();
      expect(out.content.assetIds).toEqual(["ast_1"]);
    }
    expect(out.preview.assets).toEqual([]);
  });
});

describe("rehydrateWorkflowMedia", () => {
  test("resolves deliveryUrl from assetIds", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) =>
        item.id === node.id
          ? patchNodeMedia(item, "image", "https://cdn.example/expired.png", { assetIds: ["ast_1"], status: "success" })
          : item,
      ),
    };
    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    if (out.content?.kind === "image") {
      expect(out.content.url).toBe("https://cdn.example/fresh.png");
    }
  });

  test("keeps failed image slots aligned while rehydrating delivery URLs", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) => item.id === node.id
        ? patchNodeMedia(item, "image", "https://cdn.example/old.png", {
            assetIds: ["ast_1", "", "ast_2"],
            imageAssets: [
              { url: "https://cdn.example/old.png", status: "success" },
              { url: "", status: "error", errorDetails: "生成失败" },
              { url: "https://cdn.example/old-two.png", status: "success" },
            ],
            status: "success",
          })
        : item),
    };

    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.content?.kind === "image" && out.content.urls?.map((asset) => typeof asset === "string" ? asset : `${asset.url}:${asset.status}`)).toEqual([
      "https://cdn.example/fresh.png:success",
      ":error",
      "https://cdn.example/fresh-two.png:success",
    ]);
    expect(out.content?.kind === "image" && out.content.assetIds).toEqual(["ast_1", "", "ast_2"]);
    expect(out.status).toBe("success");
  });

  test("turns an all-failed image delivery lookup into an error state", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) => item.id === node.id
        ? patchNodeMedia(item, "image", "https://cdn.example/old.png", { assetIds: ["missing"], status: "success" })
        : item),
    };

    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.status).toBe("error");
    expect(out.errorDetails).toBe("生成失败");
    expect(out.content?.kind === "image" && out.content.urls?.[0]).toMatchObject({ url: "", status: "error" });
  });
});
