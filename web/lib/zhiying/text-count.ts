/**
 * 文本计数（影策 canvas-text-editor-modal 对照）：
 * 字数 = 纯文本字符数；词数 = 拉丁词 + CJK 字符数。
 */
export function countTextChars(text: string): number {
  return [...text].length;
}

export function countTextWords(text: string): number {
  const latinWords = text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
  const cjkCharacters = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
  return latinWords + cjkCharacters;
}
