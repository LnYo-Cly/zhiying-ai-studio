import { describe, expect, test } from "vitest";
import { parseStoryboardImport } from "./storyboard-import";
import {
  countExportableShots,
  serializeStoryboardCsv,
  serializeStoryboardJson,
  serializeStoryboardMarkdown,
  storyboardExportFilename,
} from "./storyboard-export";
import type { ScriptNodeContentV2 } from "./workflow-types";

const SAMPLE: ScriptNodeContentV2 = {
  kind: "script",
  aspectRatio: "9:16",
  scenes: [
    {
      id: "sc_1",
      heading: "夜·旧城天台·外",
      synopsis: "主角顶雨勘察现场",
      body: "",
      characterRefs: [],
      shots: [
        {
          id: "sh_1",
          number: 1,
          shotSize: "WS",
          cameraAngle: "low",
          cameraMove: "dolly-in",
          visual: "霓虹雨夜天台，积水倒映冷蓝光芒 | 远景",
          dialogue: "林澈：他刚走不久。",
          sfx: "雨声、远处警笛",
          durationSeconds: 4,
          characterRefs: [],
          castNames: ["林澈"],
          promptOverride: "cyberpunk rooftop rain, low angle, slow dolly in",
          focalLength: 35,
          lighting: "蓝紫霓虹背光",
          continuityFromPrev: "cut",
        },
        {
          id: "sh_2",
          number: 2,
          shotSize: "CU",
          cameraAngle: "eye",
          cameraMove: "static",
          visual: "主角俯身拾起半张烧焦的票根，眼神凝重",
          dialogue: "",
          sfx: "纸张摩擦声",
          durationSeconds: 3,
          characterRefs: [],
          castNames: ["林澈", "神秘人"],
        },
      ],
    },
  ],
};

describe("storyboard-export", () => {
  test("counts exportable shots", () => {
    expect(countExportableShots(SAMPLE)).toBe(2);
    expect(countExportableShots({ ...SAMPLE, scenes: [] })).toBe(0);
  });

  test("round-trips Markdown table cleanly with parseStoryboardImport", () => {
    const md = serializeStoryboardMarkdown(SAMPLE);
    expect(md).toContain("| 场次 | 镜号 |");
    expect(md).toContain("\\|");
    const parsed = parseStoryboardImport(md);
    expect(parsed.format).toBe("markdown");
    expect(parsed.shots).toHaveLength(2);
    expect(parsed.shots[0]).toMatchObject({
      sceneHeading: "夜·旧城天台·外",
      number: 1,
      shotSize: "WS",
      cameraAngle: "low",
      cameraMove: "dolly-in",
      visual: "霓虹雨夜天台，积水倒映冷蓝光芒 | 远景",
      dialogue: "林澈：他刚走不久。",
      sfx: "雨声、远处警笛",
      durationSeconds: 4,
      castNames: ["林澈"],
      promptOverride: "cyberpunk rooftop rain, low angle, slow dolly in",
    });
    expect(parsed.shots[1]?.castNames).toEqual(["林澈", "神秘人"]);
  });

  test("round-trips CSV with UTF-8 BOM cleanly with parseStoryboardImport", () => {
    const csv = serializeStoryboardCsv(SAMPLE);
    expect(csv.startsWith("\ufeff")).toBe(true);
    const parsed = parseStoryboardImport(csv);
    expect(parsed.format).toBe("csv");
    expect(parsed.shots).toHaveLength(2);
    expect(parsed.shots[0]?.promptOverride).toBe("cyberpunk rooftop rain, low angle, slow dolly in");
    expect(parsed.shots[1]?.visual).toBe("主角俯身拾起半张烧焦的票根，眼神凝重");
  });

  test("round-trips JSON cleanly preserving extended director fields", () => {
    const json = serializeStoryboardJson(SAMPLE);
    const parsed = parseStoryboardImport(json);
    expect(parsed.format).toBe("json");
    expect(parsed.shots).toHaveLength(2);
    expect(parsed.shots[0]).toMatchObject({
      sceneHeading: "夜·旧城天台·外",
      focalLength: 35,
      lighting: "蓝紫霓虹背光",
      continuityFromPrev: "cut",
    });
  });

  test("builds safe filenames per format", () => {
    expect(storyboardExportFilename("markdown", "第1集:雨夜")).toBe("第1集-雨夜.md");
    expect(storyboardExportFilename("csv")).toBe("zhiying-storyboard.csv");
    expect(storyboardExportFilename("json")).toBe("zhiying-storyboard.json");
  });
});
