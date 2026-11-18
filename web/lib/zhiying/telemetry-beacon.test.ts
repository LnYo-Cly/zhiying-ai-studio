import assert from "node:assert/strict";
import { test } from "vitest";

import { pageViewRouteGroup, reportPageView } from "./telemetry-beacon";

test("maps public entry paths onto the coarse whitelist", () => {
  assert.equal(pageViewRouteGroup("/"), "/");
  assert.equal(pageViewRouteGroup("/canvas"), "/canvas");
  assert.equal(pageViewRouteGroup("/canvas/9d2f?node=secret"), "/canvas");
  assert.equal(pageViewRouteGroup("/login"), "/login");
  assert.equal(pageViewRouteGroup("/pricing/"), "/pricing");
  assert.equal(pageViewRouteGroup("/settings/profile"), "/settings");
});

test("unknown and sensitive paths collapse to /other", () => {
  assert.equal(pageViewRouteGroup("/projects/secret-project"), "/other");
  assert.equal(pageViewRouteGroup("/admin/usage"), "/other");
  assert.equal(pageViewRouteGroup(""), "/other");
  assert.equal(pageViewRouteGroup("/"), "/");
});

test("beacon posts only the route group and never sends credentials", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  assert.equal(await reportPageView("/canvas/abc?token=leak", fetcher), true);
  assert.equal(capturedUrl, "/api/backend/api/v1/public/telemetry/page-view");
  assert.equal(capturedInit?.method, "POST");
  assert.equal(capturedInit?.credentials, "omit");
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), { routeGroup: "/canvas" });
});

test("beacon failures stay silent", async () => {
  const failing = (async () => {
    throw new Error("offline");
  }) as typeof fetch;
  assert.equal(await reportPageView("/", failing), false);
});
