/**
 * AutoLink 智能引用解析（纯函数，无 DOM/React 依赖）。
 *
 * 语义对齐 BeefTV canvas-resource-references：
 * - 只解析「已连接」候选（调用方只传入已建引用的 ComposerReference）；
 * - 别名族：标题、图片N/图N/imageN/image N、视频N、音频N、文本N、裸序号 N；
 * - 歧义别名直接跳过，不猜；
 * - 不触碰已有 @token（@xxx 前缀区视为已引用）。
 */

export interface AutolinkReference {
  /** mention 节点 id（通常取 sourceNodeId）。 */
  id: string;
  nodeId?: string;
  assetId?: string;
  /** image | video | audio | text | character 等 */
  kind: string;
  /** 源节点/素材标题，可作为别名参与匹配。 */
  title: string;
  /** 引用槽位序号（1 起），对应引用卡上的编号角标。 */
  ordinal: number;
}

export interface AutolinkHit {
  reference: AutolinkReference;
  start: number;
  end: number;
  /** 命中的别名原文。 */
  matched: string;
}

export interface AutolinkAppliedToken {
  matched: string;
  token: string;
  reference: AutolinkReference;
}

export interface AutolinkResult {
  text: string;
  applied: AutolinkAppliedToken[];
  /** 因歧义被跳过的别名。 */
  ambiguousAliases: string[];
}

const KIND_LABEL: Record<string, string> = {
  image: "图片",
  video: "视频",
  audio: "音频",
  text: "文本",
  character: "角色",
  // I 引用语法：与 composer-reference-utils 的 RESOURCE_TOKEN_LABELS 对齐。
  timeline: "成片",
  scene3d: "场景",
};

const KIND_EN: Record<string, string> = {
  image: "image",
  video: "video",
  audio: "audio",
  text: "text",
  character: "character",
};

/** 中英文通用的分隔字符集合（空白/标点/边界）。 */
const SEPARATOR = /[\s,.!?;:，。！？；：、)\]}】）（【「」]/u;

function kindLabel(kind: string) {
  return KIND_LABEL[kind] ?? "素材";
}

function kindEnglish(kind: string) {
  return KIND_EN[kind] ?? "asset";
}

/** 转换后落进文本的 token 显示标签，如 图片1。 */
export function autolinkTokenLabel(reference: AutolinkReference) {
  return `${kindLabel(reference.kind)}${reference.ordinal}`;
}

/** 某引用可被指代的全部别名。 */
export function autolinkAliases(reference: AutolinkReference): Set<string> {
  const names = new Set<string>();
  const title = reference.title.trim();
  if (title) names.add(title);
  const n = reference.ordinal;
  names.add(`${kindLabel(reference.kind)}${n}`);
  names.add(`${kindEnglish(reference.kind)}${n}`);
  names.add(`${kindEnglish(reference.kind)} ${n}`);
  if (reference.kind === "image") names.add(`图${n}`);
  names.add(String(n));
  return names;
}

interface NameIndex {
  byName: Map<string, AutolinkReference | null>;
  ambiguous: string[];
}

function buildNameIndex(references: AutolinkReference[]): NameIndex {
  const byName = new Map<string, AutolinkReference | null>();
  for (const reference of references) {
    for (const name of autolinkAliases(reference)) {
      if (!byName.has(name)) {
        byName.set(name, reference);
      } else if (byName.get(name)?.id !== reference.id) {
        byName.set(name, null);
      }
    }
  }
  const ambiguous = [...byName].filter(([, ref]) => ref === null).map(([name]) => name);
  return { byName, ambiguous };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 已有 @token 区段（@[node:x]、@label 等）整体跳过。 */
const MENTION_TOKEN = /@\[[^\]]*\]|@[^\s@,.;:!?，。；：！？、)\]}】）（]+/gu;

/**
 * 扫描文本中全部可转换指代，返回命中区间。
 * 文本中的 @token 区段不扫描；裸序号要求两侧为分隔符或文本边界。
 */
export function scanAutolink(text: string, references: AutolinkReference[]): { hits: AutolinkHit[]; ambiguousAliases: string[] } {
  const { byName, ambiguous } = buildNameIndex(references);
  const names = [...byName].filter(([, ref]) => ref !== null).map(([name]) => name);
  if (!names.length || !text) return { hits: [], ambiguousAliases: ambiguous };

  const hits: AutolinkHit[] = [];
  const matcher = new RegExp(`(^|[^A-Za-z0-9_@])(${names.sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![A-Za-z0-9_])`, "gu");
  // 用 matchAll 定位 @token，得到「自由文本区段」后在段内匹配。
  const tokens = [...text.matchAll(MENTION_TOKEN)].map((m) => ({ start: m.index!, end: m.index! + m[0].length }));
  const segments: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const token of tokens) {
    if (token.start > cursor) segments.push({ start: cursor, end: token.start });
    cursor = token.end;
  }
  if (cursor < text.length) segments.push({ start: cursor, end: text.length });

  for (const segment of segments) {
    const part = text.slice(segment.start, segment.end);
    matcher.lastIndex = 0;
    for (const m of part.matchAll(matcher)) {
      const name = m[2]!;
      const reference = byName.get(name);
      if (!reference) continue;
      const prefix = m[1] ?? "";
      const start = segment.start + m.index! + prefix.length;
      const end = start + name.length;
      const nextChar = text[end];
      if (/^\d+$/u.test(name)) {
        const prevOk = start === 0 || SEPARATOR.test(text[start - 1]);
        const nextOk = end === text.length || (nextChar !== undefined && SEPARATOR.test(nextChar));
        if (!prevOk || !nextOk) continue;
      }
      hits.push({ reference, start, end, matched: name });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  return { hits, ambiguousAliases: ambiguous };
}

/**
 * 光标处即打即转：若光标前的文本以某个唯一别名收尾，返回该命中。
 * 语义对齐 BeefTV findCanvasResourceAutoLinkMatch。
 */
export function findAutolinkMatchAtCursor(text: string, cursor: number, references: AutolinkReference[]): AutolinkHit | null {
  if (cursor <= 0 || cursor > text.length) return null;
  const prefix = text.slice(0, cursor);
  // 光标正处在一个 @ 提及输入中时不触发。
  if (/@(?:\[[^\]]*|[^\s@]*)$/u.test(prefix)) return null;
  const { byName } = buildNameIndex(references);
  const candidates = [...byName]
    .filter(([, ref]) => ref !== null)
    .map(([name, reference]) => ({ name, reference: reference!, bare: /^\d+$/u.test(name) }))
    .sort((a, b) => b.name.length - a.name.length);
  for (const candidate of candidates) {
    if (!prefix.endsWith(candidate.name)) continue;
    const start = cursor - candidate.name.length;
    const previous = text[start - 1];
    const next = text[cursor];
    if (previous === "@") continue;
    if (next && /[A-Za-z0-9_]/u.test(next)) continue;
    if (candidate.bare) {
      if (previous !== undefined && !SEPARATOR.test(previous)) continue;
      if (next !== undefined && !SEPARATOR.test(next)) continue;
    }
    if (/^[A-Za-z0-9_]+$/u.test(candidate.name) && previous && /[A-Za-z0-9_]/u.test(previous)) continue;
    return { reference: candidate.reference, start, end: cursor, matched: candidate.name };
  }
  return null;
}

/**
 * 一键全文引用：把所有唯一命中替换为 @槽位 token。
 * 命中后紧跟非分隔字符时补一个空格（BeefTV needsAutoMentionSeparator 同款）。
 */
export function applyAutolink(text: string, references: AutolinkReference[]): AutolinkResult {
  const { hits, ambiguousAliases } = scanAutolink(text, references);
  if (!hits.length) return { text, applied: [], ambiguousAliases };
  const applied: AutolinkAppliedToken[] = [];
  let out = "";
  let cursor = 0;
  for (const hit of hits) {
    if (hit.start < cursor) continue;
    const token = `@${autolinkTokenLabel(hit.reference)}`;
    out += text.slice(cursor, hit.start);
    const nextChar = text[hit.end];
    const separator = nextChar !== undefined && !SEPARATOR.test(nextChar) ? " " : "";
    out += token + separator;
    applied.push({ matched: hit.matched, token, reference: hit.reference });
    cursor = hit.end;
  }
  out += text.slice(cursor);
  return { text: out, applied, ambiguousAliases };
}
