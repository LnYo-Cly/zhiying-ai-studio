/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { api } from "@/lib/auth/auth-client";
import { getFilmCompileStatus, pollFilmCompile, submitFilmCompile, type FilmCompileStatus } from "@/lib/zhiying/film-compile-api";
import { buildCompileShots, compileTransition, formatTimecode, FilmTab, type FilmShotRow } from "./film-tab";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));

function row(number: number, patch: Partial<FilmShotRow> = {}): FilmShotRow {
  return {
    number,
    title: `镜头${number}`,
    videoUrl: "https://storage/shot.mp4",
    assetId: `ast_${number}`,
    durationSeconds: 5,
    measured: true,
    transition: "cut",
    ready: true,
    ...patch,
  };
}

function status(patch: Partial<FilmCompileStatus>): FilmCompileStatus {
  return { taskId: "film_1", projectId: "p1", status: "queued", createdAt: "", updatedAt: "", ...patch };
}

test("buildCompileShots：只收就绪且有 assetId 的镜，match-cut→cut，估算时长不送", () => {
  const shots = buildCompileShots([
    row(1, { transition: "dissolve", durationSeconds: 4.2 }),
    row(2, { transition: "match-cut" }),
    row(3, { measured: false }),
    row(4, { ready: false }),
    row(5, { assetId: undefined }),
  ]);
  assert.deepEqual(shots, [
    { assetId: "ast_1", transition: "dissolve", durationSeconds: 4.2 },
    { assetId: "ast_2", transition: "cut", durationSeconds: 5 },
    { assetId: "ast_3", transition: "cut" },
  ]);
});

test("formatTimecode：mm:ss 补零", () => {
  assert.equal(formatTimecode(0), "00:00");
  assert.equal(formatTimecode(5), "00:05");
  assert.equal(formatTimecode(65), "01:05");
  assert.equal(formatTimecode(600), "10:00");
});

test("compileTransition：dissolve 保留，其余归 cut", () => {
  assert.equal(compileTransition("dissolve"), "dissolve");
  assert.equal(compileTransition("cut"), "cut");
  assert.equal(compileTransition("match-cut"), "cut");
});

test("api client：submit POST 路径与 body、status GET 编码路径", async () => {
  vi.mocked(api).mockResolvedValue(status({ status: "queued" }));
  await submitFilmCompile("p1", [{ assetId: "a1", transition: "cut" }]);
  assert.equal(vi.mocked(api).mock.calls[0][0], "/api/v1/film/compile");
  assert.deepEqual(vi.mocked(api).mock.calls[0][1], { method: "POST", body: { projectId: "p1", shots: [{ assetId: "a1", transition: "cut" }] } });

  await getFilmCompileStatus("film/abc");
  assert.equal(vi.mocked(api).mock.calls[1][0], "/api/v1/film/compile/film%2Fabc");
});

test("pollFilmCompile：queued→running→succeeded 序列透传并返回终态", async () => {
  vi.mocked(api)
    .mockResolvedValueOnce(status({ status: "queued" }))
    .mockResolvedValueOnce(status({ status: "running" }))
    .mockResolvedValueOnce(status({ status: "succeeded", resultVideoUri: "rustfs://film/x.mp4" }));
  const seen: string[] = [];
  const final = await pollFilmCompile("film_1", (value) => seen.push(value.status), 1);
  assert.deepEqual(seen, ["queued", "running", "succeeded"]);
  assert.equal(final.status, "succeeded");
  assert.equal(final.resultVideoUri, "rustfs://film/x.mp4");
});

test("film-tab 渲染：全部就绪（无缺镜文案、预览可用）", () => {
  const html = renderToStaticMarkup(
    <FilmTab projectId="p1" rows={[row(1), row(2, { durationSeconds: 7 })]} onPatchTransition={() => undefined} onJumpShot={() => undefined} />,
  );
  assert.ok(html.includes("2 镜"));
  assert.ok(html.includes("00:12"));
  assert.ok(!html.includes("镜缺视频"));
  assert.ok(!html.includes('disabled=""'));
  assert.ok(html.includes("✓ 就绪"));
  assert.ok(html.includes("data-film-row=\"1\""));
});

test("film-tab 渲染：缺镜态（计数/缺行/预览禁用、match-cut 只读）", () => {
  const html = renderToStaticMarkup(
    <FilmTab
      projectId="p1"
      rows={[
        row(1),
        row(2, { ready: false, videoUrl: undefined, assetId: undefined, measured: false, durationSeconds: 4 }),
        row(3, { transition: "match-cut" }),
      ]}
      onPatchTransition={() => undefined}
      onJumpShot={() => undefined}
    />,
  );
  assert.ok(html.includes("1 镜缺视频"));
  assert.ok(html.includes("缺视频"));
  assert.ok(html.includes("data-film-row=\"2\""));
  assert.ok(html.includes("~4.0s"));
  assert.ok(html.includes("承接上镜"));
  // 预览按钮禁用、合成导出（2 镜就绪）可用：至少出现一个 disabled
  assert.ok(html.includes('disabled=""'));
});
