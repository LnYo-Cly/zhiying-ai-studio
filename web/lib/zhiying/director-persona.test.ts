import assert from "node:assert/strict";
import { test } from "vitest";

import {
  DIRECTOR_AUTO_ID,
  DIRECTOR_PERSONAS,
  DIRECTOR_QUICK_ACTIONS,
  directorPersonaById,
  withDirectorPersona,
} from "./director-persona";

test("导演人格注册表：auto 置顶且无注入，预设人格均有 avatar/风格/指令", () => {
  assert.equal(DIRECTOR_PERSONAS[0].id, DIRECTOR_AUTO_ID);
  assert.equal(DIRECTOR_PERSONAS[0].prompt, "");
  for (const persona of DIRECTOR_PERSONAS) {
    assert.ok(persona.name.trim());
    assert.ok(persona.avatar.trim());
    assert.ok(persona.styleNote.trim());
  }
  // 非 auto 人格必须携带指令前缀（否则人格等于没选）
  for (const persona of DIRECTOR_PERSONAS.slice(1)) assert.ok(persona.prompt.includes(persona.name));
});

test("directorPersonaById：未知/空 id 回落 auto", () => {
  assert.equal(directorPersonaById(undefined).id, DIRECTOR_AUTO_ID);
  assert.equal(directorPersonaById("not-exist").id, DIRECTOR_AUTO_ID);
  assert.equal(directorPersonaById("visual").id, "visual");
});

test("withDirectorPersona：auto 原样；人格行置于提交文本最前", () => {
  assert.equal(withDirectorPersona("@剧本 帮我拆镜", DIRECTOR_AUTO_ID), "@剧本 帮我拆镜");
  const wrapped = withDirectorPersona("正文", "narrative");
  assert.ok(wrapped.startsWith("【导演人格·叙事导演】"));
  assert.ok(wrapped.endsWith("\n正文"));
});

test("快捷动作：两条预设含 LibTV 要求的两个入口", () => {
  const ids = DIRECTOR_QUICK_ACTIONS.map((action) => action.id);
  assert.ok(ids.includes("polish-shot-language"));
  assert.ok(ids.includes("one-line-storyboard"));
  assert.ok(DIRECTOR_QUICK_ACTIONS.every((action) => action.label && action.draftPrefix.endsWith("：")));
});
