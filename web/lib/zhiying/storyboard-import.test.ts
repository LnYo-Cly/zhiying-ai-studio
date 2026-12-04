import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { applyImportedStoryboard, parseStoryboardImport } from "./storyboard-import";
import type { ScriptNodeContentV2 } from "./workflow-types";

describe("parseStoryboardImport: JSON", () => {
  test("解析 JSON 数组并保真保留全字段", () => {
    const input = JSON.stringify([
      {
        shotNo: 1,
        scene: "INT. 雨夜天台 - 夜",
        shotSize: "全景",
        cameraAngle: "仰拍",
        cameraMove: "推镜",
        visualPrompt: "霓虹倒映积水，少女站在天台边缘",
        promptOverride: "wide shot, neon rooftop rain, cinematic lighting",
        dialogue: "今晚必须有个了断。",
        sfx: "雷声与暴雨",
        characters: ["林晚", "@陈默"],
        duration: "6s",
        focalLength: "35mm",
        lighting: "冷青侧逆光",
        performance: "克制凝视",
        transition: "叠化",
      },
    ]);
    const res = parseStoryboardImport(input);
    assert.equal(res.format, "json");
    assert.equal(res.warnings.length, 0);
    assert.equal(res.shots.length, 1);
    const [shot] = res.shots;
    assert.equal(shot.number, 1);
    assert.equal(shot.sceneHeading, "INT. 雨夜天台 - 夜");
    assert.equal(shot.shotSize, "WS");
    assert.equal(shot.cameraAngle, "low");
    assert.equal(shot.cameraMove, "dolly-in");
    assert.equal(shot.visual, "霓虹倒映积水，少女站在天台边缘");
    assert.equal(shot.promptOverride, "wide shot, neon rooftop rain, cinematic lighting");
    assert.equal(shot.dialogue, "今晚必须有个了断。");
    assert.equal(shot.sfx, "雷声与暴雨");
    assert.deepEqual(shot.castNames, ["林晚", "陈默"]);
    assert.equal(shot.durationSeconds, 6);
    assert.equal(shot.focalLength, 35);
    assert.equal(shot.lighting, "冷青侧逆光");
    assert.equal(shot.performance, "克制凝视");
    assert.equal(shot.continuityFromPrev, "dissolve");
  });

  test("解析 { shots: [...] } 与 { scenes: [...] } 两种对象形态", () => {
    const wrapped = parseStoryboardImport(JSON.stringify({
      shots: [{ number: 2, shotSize: "CU", cameraMove: "orbit", visual: "特写瞳孔", dialogue: "", duration: 4 }],
    }));
    assert.equal(wrapped.format, "json");
    assert.equal(wrapped.shots.length, 1);
    assert.equal(wrapped.shots[0].shotSize, "CU");
    assert.equal(wrapped.shots[0].cameraMove, "orbit");

    const byScenes = parseStoryboardImport(JSON.stringify({
      scenes: [
        { heading: "场一：地铁站", shots: [{ visual: "闸机人潮", durationSeconds: 3 }] },
        { heading: "场二：旧书店", shots: [{ visual: "翻开旧日记", durationSeconds: 5 }] },
      ],
    }));
    assert.equal(byScenes.shots.length, 2);
    assert.equal(byScenes.shots[0].sceneHeading, "场一：地铁站");
    assert.equal(byScenes.shots[1].sceneHeading, "场二：旧书店");
  });

  test("非法 JSON 返回格式 json 与明确提示且不抛错", () => {
    const res = parseStoryboardImport("{broken json");
    assert.equal(res.format, "json");
    assert.equal(res.shots.length, 0);
    assert.equal(res.warnings.length, 1);
    assert.match(res.warnings[0].message, /JSON 解析失败/);
  });
});

describe("parseStoryboardImport: CSV & TSV", () => {
  test("解析带引号逗号、双引号转义与 UTF-8 BOM 的中文 CSV", () => {
    const csv = `\uFEFF镜号,景别,运镜,画面,提示词,台词,角色,时长
1,特写,缓推,"雨滴滑落伞沿, 眼神坚定","close-up, rain on umbrella","""别回头。""",林晚、陈默,4.5秒
2,远景,升降,"城市夜景，灯火万家","","",老周,8s`;
    const res = parseStoryboardImport(csv);
    assert.equal(res.format, "csv");
    assert.equal(res.warnings.length, 0);
    assert.equal(res.shots.length, 2);
    assert.equal(res.shots[0].shotSize, "CU");
    assert.equal(res.shots[0].cameraMove, "dolly-in");
    assert.equal(res.shots[0].visual, "雨滴滑落伞沿, 眼神坚定");
    assert.equal(res.shots[0].promptOverride, "close-up, rain on umbrella");
    assert.equal(res.shots[0].dialogue, '"别回头。"');
    assert.deepEqual(res.shots[0].castNames, ["林晚", "陈默"]);
    assert.equal(res.shots[0].durationSeconds, 4.5);
    assert.equal(res.shots[1].shotSize, "EWS");
    assert.equal(res.shots[1].cameraMove, "crane");
  });

  test("解析制表符分隔 TSV 并记录无法识别字段的告警", () => {
    const tsv = [
      "shotNo\tshotSize\tcameraMove\tvisual\tduration",
      "1\t未知景别\t横摇\t走廊奔跑\tinvalid",
      "2\t中近景\t跟拍\t\t3",
    ].join("\n");
    const res = parseStoryboardImport(tsv);
    assert.equal(res.format, "tsv");
    assert.equal(res.shots.length, 1);
    assert.equal(res.shots[0].shotSize, "MS");
    assert.equal(res.shots[0].cameraMove, "pan");
    assert.equal(res.shots[0].durationSeconds, 5);
    assert.equal(res.warnings.length, 3);
  });
});

describe("parseStoryboardImport: Markdown 表格", () => {
  test("解析标准 Markdown 表格并支持转义竖线与仅有提示词列回填", () => {
    const md = `
分镜导出：
| 镜号 | 景别 | 运镜 | 提示词 | 台词 | 角色 | 时长 |
| :---: | --- | --- | --- | --- | --- | ---: |
| 1 | 大特写 | 环绕 | 怀表特写 \\| 指针停在零点 | 时间到了 | 林晚 | 3s |
| 2 | 全景 | 手持 | 巷口追逐背影 | | 林晚, 追兵 | 6s |
`;
    const res = parseStoryboardImport(md);
    assert.equal(res.format, "markdown");
    assert.equal(res.shots.length, 2);
    assert.equal(res.shots[0].shotSize, "ECU");
    assert.equal(res.shots[0].cameraMove, "orbit");
    assert.equal(res.shots[0].visual, "怀表特写 | 指针停在零点");
    assert.equal(res.shots[0].promptOverride, "怀表特写 | 指针停在零点");
    assert.deepEqual(res.shots[1].castNames, ["林晚", "追兵"]);
    assert.equal(res.warnings.length, 2); // 两行无独立画面列，已由提示词列回填
  });
});

describe("applyImportedStoryboard", () => {
  const existing: ScriptNodeContentV2 = {
    kind: "script",
    aspectRatio: "9:16",
    styleRefNodeId: "node_style_1",
    scenes: [{
      id: "sc_old",
      heading: "原有场次",
      synopsis: "",
      body: "",
      characterRefs: [],
      shots: [{
        id: "sh_old", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
        visual: "旧镜头", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
      }],
    }],
  };

  test("append 模式追加至末场并自动匹配画布角色节点且重编连续镜号", () => {
    const parsed = parseStoryboardImport("镜号,画面,角色,时长\n1,新镜头A,林晚,4\n2,新镜头B,陈默,5");
    const next = applyImportedStoryboard(existing, parsed.shots, "append", [
      { id: "node_char_lin", title: "林晚" },
    ]);
    assert.equal(next.aspectRatio, "9:16");
    assert.equal(next.styleRefNodeId, "node_style_1");
    assert.equal(next.scenes.length, 1);
    assert.equal(next.scenes[0].shots.length, 3);
    assert.deepEqual(next.scenes[0].shots.map((s) => s.number), [1, 2, 3]);
    assert.deepEqual(next.scenes[0].shots[1].characterRefs, ["node_char_lin"]);
  });

  test("replace 模式按 sceneHeading 分组替换原分镜", () => {
    const parsed = parseStoryboardImport(JSON.stringify([
      { scene: "场一", visual: "A1", duration: 3 },
      { scene: "场一", visual: "A2", duration: 4 },
      { scene: "场二", visual: "B1", duration: 5 },
    ]));
    const next = applyImportedStoryboard(existing, parsed.shots, "replace");
    assert.equal(next.scenes.length, 2);
    assert.equal(next.scenes[0].heading, "场一");
    assert.equal(next.scenes[0].shots.length, 2);
    assert.equal(next.scenes[1].heading, "场二");
    assert.deepEqual(next.scenes.flatMap((s) => s.shots.map((sh) => sh.number)), [1, 2, 3]);
  });
});
