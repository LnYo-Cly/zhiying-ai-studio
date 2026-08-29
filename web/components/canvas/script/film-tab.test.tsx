/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { api } from "@/lib/auth/auth-client";
import { getFilmCompileStatus, pollFilmCompile, submitFilmCompile, type FilmCompileStatus } from "@/lib/zhiying/film-compile-api";
import { buildCompileShots, compileTransition, formatTimecode, FilmTab, type FilmShotRow } from "./film-tab";
import { buildSrt, srtTimecode } from "./film-tab-rows";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));

function row(number: number, patch: Partial<FilmShotRow> = {}): FilmShotRow {
  return {
    number,
    title: `镜头${number}`,
    sceneId: `sc_${Math.ceil(number / 2)}`,
    sceneHeading: `INT. 场${Math.ceil(number / 2)} - 夜`,
    videoUrl: "https://storage/shot.mp4",
    assetId: `ast_${number}`,
    dialogue: "",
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

test("buildCompileShots：只收就绪且有 assetId 的镜，match-cut→cut，估算时长不送，有配音带 audioAssetId", () => {
  const shots = buildCompileShots([
    row(1, { transition: "dissolve", durationSeconds: 4.2 }),
    row(2, { transition: "match-cut", audioAssetId: "aud_2" }),
    row(3, { measured: false }),
    row(4, { ready: false }),
    row(5, { assetId: undefined }),
  ]);
  assert.deepEqual(shots, [
    { assetId: "ast_1", transition: "dissolve", durationSeconds: 4.2 },
    { assetId: "ast_2", transition: "cut", durationSeconds: 5, audioAssetId: "aud_2" },
    { assetId: "ast_3", transition: "cut" },
  ]);
});

test("srtTimecode：HH:MM:SS,mmm 补零与毫秒", () => {
  assert.equal(srtTimecode(0), "00:00:00,000");
  assert.equal(srtTimecode(1.5), "00:00:01,500");
  assert.equal(srtTimecode(65.25), "00:01:05,250");
  assert.equal(srtTimecode(3661.999), "01:01:01,999");
});

test("buildSrt：就绪镜按序累计时间码，空台词镜占时长、未就绪镜跳过不占，序号重排", () => {
  const srt = buildSrt([
    row(2, { dialogue: "第二镜台词", durationSeconds: 4 }),
    row(1, { dialogue: "  ", durationSeconds: 3 }),
    row(3, { dialogue: "缺镜台词", ready: false, videoUrl: undefined, assetId: undefined, durationSeconds: 6 }),
    row(4, { dialogue: "第四镜\n台词换行" }),
  ]);
  assert.equal(srt,
    "1\n00:00:03,000 --> 00:00:07,000\n第二镜台词\n"
    + "\n2\n00:00:07,000 --> 00:00:12,000\n第四镜\n台词换行\n");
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

test("api client：submit POST 路径与 body（含画幅/BGM 选项）、status GET 编码路径", async () => {
  vi.mocked(api).mockResolvedValue(status({ status: "queued" }));
  await submitFilmCompile("p1", [{ assetId: "a1", transition: "cut", audioAssetId: "aud_1" }], {
    aspectRatio: "9:16",
    bgmAssetId: "bgm_1",
  });
  assert.equal(vi.mocked(api).mock.calls[0][0], "/api/v1/film/compile");
  assert.deepEqual(vi.mocked(api).mock.calls[0][1], {
    method: "POST",
    body: {
      projectId: "p1",
      shots: [{ assetId: "a1", transition: "cut", audioAssetId: "aud_1" }],
      aspectRatio: "9:16",
      bgmAssetId: "bgm_1",
    },
  });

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

test("film-tab 渲染：全部就绪（播放器常驻 + 时间轨道 + 场头分隔卡）", () => {
  const html = renderToStaticMarkup(
    <FilmTab projectId="p1" rows={[row(1), row(2, { durationSeconds: 7, dialogue: "台词", audioAssetId: "aud_2" })]} onPatchTransition={() => undefined} onJumpShot={() => undefined} />,
  );
  assert.ok(html.includes("2 镜"));
  assert.ok(html.includes("00:12"));
  assert.ok(!html.includes("镜缺视频"));
  // 工具条可用：全屏预览未被禁用（播放器「上一镜」在首镜处本就该禁用；匹配 disabled="" 避开 Tailwind disabled: 类名）
  assert.ok(!/disabled=""[^>]*data-film-fullscreen|data-film-fullscreen[^>]*disabled=""/.test(html));
  // 播放器主区（整片模式）+ 轨道卡片条
  assert.ok(html.includes('data-film-player="full"'));
  assert.ok(html.includes("data-film-track"));
  assert.ok(html.includes('data-film-card="1"'));
  assert.ok(html.includes('data-film-card="2"'));
  assert.ok(html.includes('src="https://storage/shot.mp4"'));
  // 起始时间码细条：第二镜 00:05 起；画幅 badge 缺省 16:9
  assert.ok(html.includes("00:00"));
  assert.ok(html.includes("00:05"));
  assert.ok(html.includes('data-film-ratio="16:9"'));
  // 有配音的镜卡带音符；有台词时导出字幕可用（不出现 disabled）
  assert.ok(html.includes("data-film-dub"));
  assert.ok(html.includes("导出字幕"));
  assert.ok(html.includes("BGM"));
});

test("film-tab 渲染：缺镜态（计数/生成画面入口/时间码占位、match-cut 只读）", () => {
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
  // 未就绪卡：空态 + 生成画面按钮 + 时间码占位 + 估算 ~ 标记 + 时长 spinbutton
  assert.ok(html.includes('data-film-generate="2"'));
  assert.ok(html.includes("生成画面"));
  assert.ok(html.includes("--:--"));
  assert.ok(html.includes("~"));
  assert.ok(html.includes('data-film-duration="2"'));
  assert.ok(html.includes("承接上镜"));
  // 全屏预览禁用（无就绪镜）、合成导出（2 镜就绪）可用：至少出现一个 disabled
  assert.ok(html.includes('disabled=""'));
});

test("film-tab 渲染：无就绪镜播放器空态引导（跳首镜）", () => {
  const html = renderToStaticMarkup(
    <FilmTab projectId="p1" rows={[row(2, { ready: false, videoUrl: undefined, assetId: undefined })]} onPatchTransition={() => undefined} onJumpShot={() => undefined} />,
  );
  assert.ok(html.includes("data-film-empty"));
  assert.ok(html.includes("去分镜 Tab 生成画面"));
  assert.ok(!html.includes("data-film-player"));
});

test("film-tab 渲染：拖拽接线容错（缺 onReorder props 时不可拖，接线后开）", () => {
  const base = { projectId: "p1" as const, rows: [row(1), row(2)], onPatchTransition: () => undefined, onJumpShot: () => undefined };
  const off = renderToStaticMarkup(<FilmTab {...base} />);
  assert.ok(!off.includes('draggable="true"'));
  const on = renderToStaticMarkup(
    <FilmTab {...base} onReorderShots={() => undefined} onReorderScenes={() => undefined} />,
  );
  assert.ok(on.includes('draggable="true"'));
  // 场头分隔卡在场（两镜同场 sc_1 → 一张场卡）
  assert.ok(on.includes("场 1"));
});
