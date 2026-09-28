import { describe, expect, it } from "vitest";
import {
  assistantPlainText,
  buildDocAdjustPrompt,
  buildDocSeedPrompt,
  buildDocSkeletonMarkdown,
  buildEpisodePrompt,
  buildSectionRewritePrompt,
  buildStoryAdaptPrompt,
  docMarkdownOf,
  docMarkdownToRichText,
  latestAssistantAfter,
  listDocHeadings,
  richTextToDocMarkdown,
  SCRIPT_DOC_SECTIONS,
  SCRIPT_DOC_SECTIONS_HINT,
  withDocMarkdown,
} from "./script-doc";
import type { AgentMessage } from "./agent-operation-model";
import type { SceneSection, ScriptNodeContentV2 } from "./workflow-types";

const scene: SceneSection = { id: "s1", heading: "INT. 天台 - 夜", synopsis: "", body: "正文", characterRefs: [], shots: [] };

function contentOf(overrides: Partial<ScriptNodeContentV2> = {}): ScriptNodeContentV2 {
  return { kind: "script", scenes: [scene], ...overrides };
}

describe("docMarkdownOf / withDocMarkdown", () => {
  it("读写 screenplay.source，其余字段原样保留", () => {
    const content = contentOf();
    expect(docMarkdownOf(content)).toBe("");
    const next = withDocMarkdown(content, "## 故事大纲\nabc");
    expect(docMarkdownOf(next)).toBe("## 故事大纲\nabc");
    expect(next.scenes).toEqual([scene]);
    expect(next.kind).toBe("script");
    expect(next.screenplay?.format).toBe("plain");
  });

  it("已有 fountain 格式时保留 format", () => {
    const content = contentOf({ screenplay: { format: "fountain", source: "x" } });
    expect(withDocMarkdown(content, "y").screenplay?.format).toBe("fountain");
  });
});

describe("markdown ↔ TipTap JSON", () => {
  it("round-trip 保留分节 heading", () => {
    const markdown = `## 故事大纲\n\n第一段。\n\n## 人物小传\n\n- 林晚：主角\n`;
    const doc = docMarkdownToRichText(markdown);
    expect(doc.type).toBe("doc");
    expect(richTextToDocMarkdown(doc)).toContain("## 故事大纲");
    expect(richTextToDocMarkdown(doc)).toContain("## 人物小传");
  });
});

describe("listDocHeadings", () => {
  it("提取顶层 heading（含 index/level），非 heading 忽略", () => {
    const doc = docMarkdownToRichText(`# 标题\n\n正文\n\n## 故事大纲\n\n## 世界观\n\n- 列表项`);
    const headings = listDocHeadings(doc);
    expect(headings.map((h) => h.text)).toEqual(["标题", "故事大纲", "世界观"]);
    expect(headings[0]).toMatchObject({ index: 0, level: 1 });
    expect(headings[1]).toMatchObject({ index: 2, level: 2 });
  });

  it("空/非法文档返回 []", () => {
    expect(listDocHeadings(undefined)).toEqual([]);
    expect(listDocHeadings({ type: "doc", content: [] })).toEqual([]);
  });
});

describe("buildDocSkeletonMarkdown", () => {
  it("骨架包含全部固定分节标题", () => {
    const skeleton = buildDocSkeletonMarkdown();
    for (const section of SCRIPT_DOC_SECTIONS) {
      expect(skeleton).toContain(`## ${section}`);
    }
    expect(skeleton).toContain(SCRIPT_DOC_SECTIONS_HINT);
  });
});

describe("prompt builders", () => {
  it("buildDocSeedPrompt 带节点标题与分节骨架", () => {
    const prompt = buildDocSeedPrompt("逆袭之路");
    expect(prompt).toContain("「逆袭之路」");
    expect(prompt).toContain("## 故事大纲");
  });

  it("buildStoryAdaptPrompt 内嵌原始故事", () => {
    const prompt = buildStoryAdaptPrompt("一个女孩重生回到末世前……");
    expect(prompt).toContain("原始故事：\n一个女孩重生回到末世前……");
    expect(prompt).toContain("## 世界观");
  });

  it("buildDocAdjustPrompt 带反馈与当前文档", () => {
    const prompt = buildDocAdjustPrompt("把结局改成开放式", "## 故事大纲\n旧结局");
    expect(prompt).toContain("反馈：把结局改成开放式");
    expect(prompt).toContain("当前文档：\n## 故事大纲\n旧结局");
  });

  it("buildEpisodePrompt 指向第 N 集且带场景头格式要求", () => {
    const prompt = buildEpisodePrompt("## 故事大纲\nabc", 2);
    expect(prompt).toContain("第 2 集");
    expect(prompt).toContain("INT./EXT.");
    expect(prompt).toContain("设定文档：\n## 故事大纲\nabc");
  });
});

describe("buildSectionRewritePrompt（段选上下文构造）", () => {
  it("含分节名、选中片段与指令", () => {
    const prompt = buildSectionRewritePrompt({ section: "人物小传", selectedText: "林晚是主角", instruction: "更腹黑", docMarkdown: "## 人物小传\n林晚是主角" });
    expect(prompt).toContain("「人物小传」");
    expect(prompt).toContain("要求：更腹黑");
    expect(prompt).toContain("选中片段：\n林晚是主角");
    expect(prompt).toContain("所在文档");
  });

  it("缺省字段不出现对应片段", () => {
    const prompt = buildSectionRewritePrompt({ selectedText: "片段" });
    expect(prompt).not.toContain("「");
    expect(prompt).not.toContain("要求：");
    expect(prompt).not.toContain("所在文档");
  });
});

describe("latestAssistantAfter / assistantPlainText", () => {
  const user: AgentMessage = { id: "u1", role: "user", text: "hi" };
  const asst = (id: string, text = "ok"): AgentMessage => ({ id, role: "assistant", text });

  it("返回 baseline 之后最近的 assistant 消息", () => {
    const messages = [user, asst("a1", "first"), user, asst("a2", "latest")];
    expect(latestAssistantAfter(messages, 3)?.id).toBe("a2");
    expect(latestAssistantAfter(messages, 2)?.id).toBe("a2");
    expect(latestAssistantAfter(messages, 4)).toBeNull();
  });

  it("跳过 error assistant 消息", () => {
    const messages = [user, { ...asst("e1"), error: { code: "x", message: "boom" } }];
    expect(latestAssistantAfter(messages, 1)).toBeNull();
  });

  it("assistantPlainText：parts 拼接优先于 text", () => {
    const withParts: AgentMessage = { ...asst("p"), parts: [{ type: "reasoning", text: "思考" }, { type: "text", text: "正文一" }, { type: "text", text: "正文二" }] };
    expect(assistantPlainText(withParts)).toBe("正文一\n正文二");
    expect(assistantPlainText(asst("q", "  纯文本  "))).toBe("纯文本");
  });
});
