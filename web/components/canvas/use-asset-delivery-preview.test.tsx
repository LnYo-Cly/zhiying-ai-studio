/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { beforeEach, describe, test, vi } from "vitest";
import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useAssetDeliveryPreviewUrl } from "./use-asset-delivery-preview";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/auth/auth-client", () => ({
  api: apiMock,
  getStoredUser: () => null,
}));

const FRESH = `https://cdn.example/fresh.png?expires=${Math.floor(Date.now() / 1000) + 300}&signature=fresh`;
const FRESH_2 = `https://cdn.example/fresh-2.png?expires=${Math.floor(Date.now() / 1000) + 300}&signature=fresh2`;
const NEAR_EXPIRY = `/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=${Math.floor(Date.now() / 1000) + 10}&signature=old`;
const STABLE = `/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=${Math.floor(Date.now() / 1000) + 300}&signature=stable`;

type HookResult = ReturnType<typeof useAssetDeliveryPreviewUrl>;

function Harness({ projectId, assetId, src, sink }: { projectId?: string; assetId?: string; src: string; sink: (r: HookResult) => void }) {
  const result = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  const sinkRef = useRef(sink);
  sinkRef.current = sink;
  useEffect(() => { sinkRef.current(result); });
  return null;
}

async function mount(props: { projectId?: string; assetId?: string; src: string }): Promise<{ host: HTMLDivElement; root: Root; latest: () => HookResult }> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  let current: HookResult | null = null;
  await act(async () => {
    root.render(<Harness {...props} sink={(r) => { current = r; }} />);
  });
  return { host, root, latest: () => current! };
}

async function flush() {
  await act(async () => { await Promise.resolve(); });
}

beforeEach(() => {
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    assert.ok(path.includes("/projects/prj_1/assets/ast_1"), `unexpected path ${path}`);
    return { deliveryUrl: FRESH };
  });
});

describe("useAssetDeliveryPreviewUrl", () => {
  test("passes non-delivery and fresh signed urls through without refresh", async () => {
    const blob = await mount({ src: "blob:http://localhost/abc" });
    assert.equal(blob.latest().src, "blob:http://localhost/abc");
    assert.equal(apiMock.mock.calls.length, 0);
    await act(async () => { blob.root.unmount(); });

    const fresh = await mount({ src: STABLE });
    await flush();
    assert.equal(fresh.latest().src, STABLE);
    assert.equal(apiMock.mock.calls.length, 0);
    await act(async () => { fresh.root.unmount(); });
  });

  test("proactively refreshes a near-expiry signed url derived from the url itself", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    apiMock.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const mounted = await mount({ src: NEAR_EXPIRY });
    // 在途续签期间继续服务旧地址
    assert.equal(mounted.latest().src, NEAR_EXPIRY);
    assert.equal(mounted.latest().refreshing, true);
    await act(async () => { resolve({ deliveryUrl: FRESH }); });
    await flush();
    assert.equal(mounted.latest().src, FRESH);
    assert.equal(mounted.latest().failed, false);
    assert.equal(apiMock.mock.calls.length, 1);
    await act(async () => { mounted.root.unmount(); });
  });

  test("media error triggers one forced refresh; a second error marks failed", async () => {
    const mounted = await mount({ src: STABLE });
    await flush();
    assert.equal(mounted.latest().src, STABLE);

    await act(async () => { mounted.latest().onError(); });
    assert.equal(mounted.latest().src, FRESH);
    assert.equal(mounted.latest().retrying, false);
    assert.equal(mounted.latest().failed, false);

    apiMock.mockImplementation(async () => ({ deliveryUrl: FRESH_2 }));
    await act(async () => { mounted.latest().onError(); });
    assert.equal(mounted.latest().failed, true);
    await act(async () => { mounted.root.unmount(); });
  });

  test("failed stays failed after refresh retry is exhausted", async () => {
    apiMock.mockRejectedValue(new Error("offline"));
    const mounted = await mount({ src: STABLE });
    await flush();
    await act(async () => { mounted.latest().onError(); });
    assert.equal(mounted.latest().failed, true);
    assert.equal(mounted.latest().src, STABLE);
    await act(async () => { mounted.root.unmount(); });
  });

  test("unresolvable source without refs fails on error instead of refreshing", async () => {
    const mounted = await mount({ src: "https://cdn.example/plain.png" });
    await flush();
    await act(async () => { mounted.latest().onError(); });
    assert.equal(mounted.latest().failed, true);
    assert.equal(apiMock.mock.calls.length, 0);
    await act(async () => { mounted.root.unmount(); });
  });
});
