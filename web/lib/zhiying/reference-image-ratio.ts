export type RatioSource = "default" | "reference" | "user";

export type RatioReference = {
  sourceNodeKind: string;
  sourceNodeId?: string;
  assetId?: string;
  previewAssetId?: string;
};

type RatioContent = {
  kind?: string;
  width?: number;
  height?: number;
  ratio?: string;
  assetIds?: string[];
};

type RatioNode = { id: string; content?: unknown };

type RatioAsset = { id: string; width?: number; height?: number; ratio?: string };

export type RatioAssetLibrary = { referenceImages?: readonly RatioAsset[] };

export type RatioSettings = { ratio: string; ratioSource?: RatioSource };

function parseRatio(value: string | undefined): [number, number] | null {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/u);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? [width, height] : null;
}

function positive(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function directionOf(aspect: number): "landscape" | "portrait" | "square" {
  return aspect > 1 ? "landscape" : aspect < 1 ? "portrait" : "square";
}

function closestRatio(width: number, height: number, allowed: readonly string[]): string | null {
  const source = width / height;
  const candidates = allowed.flatMap((ratio) => {
    const dims = parseRatio(ratio);
    return dims ? [{ ratio, aspect: dims[0] / dims[1] }] : [];
  });
  if (!candidates.length) return null;
  const sourceDirection = directionOf(source);
  const sameDirection = candidates.filter((candidate) => directionOf(candidate.aspect) === sourceDirection);
  const pool = sameDirection.length ? sameDirection : candidates;
  let best = pool[0]!;
  let bestDistance = Math.abs(Math.log(source / best.aspect));
  for (const candidate of pool.slice(1)) {
    const distance = Math.abs(Math.log(source / candidate.aspect));
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best.ratio;
}

/**
 * 第一张上游图片引用 → 模型允许的最接近比例。
 * 优先源节点记录的比例/像素尺寸，其次引用资产在素材库里的宽高；Auto 不参与匹配。
 */
export function inferReferenceImageRatio(args: {
  references: readonly RatioReference[];
  pickableNodes: readonly RatioNode[];
  assetLibrary?: RatioAssetLibrary | null;
  allowedRatios: readonly string[];
}): string | null {
  const imageReference = args.references.find((reference) => reference.sourceNodeKind === "image");
  if (!imageReference) return null;
  const allowed = args.allowedRatios.filter((ratio) => ratio !== "Auto" && parseRatio(ratio));
  const node = args.pickableNodes.find((candidate) => candidate.id === imageReference.sourceNodeId);
  const content = node?.content as RatioContent | undefined;
  const contentRatio = content?.kind === "image" ? content.ratio : undefined;
  if (contentRatio && allowed.includes(contentRatio)) return contentRatio;

  const assetIds = [
    imageReference.assetId,
    imageReference.previewAssetId,
    ...(content?.kind === "image" ? content.assetIds ?? [] : []),
  ].filter((assetId): assetId is string => Boolean(assetId));
  const asset = args.assetLibrary?.referenceImages?.find((candidate) => assetIds.includes(candidate.id));
  if (asset?.ratio && allowed.includes(asset.ratio)) return asset.ratio;

  const width = positive(content?.kind === "image" ? content.width : undefined) ?? positive(asset?.width);
  const height = positive(content?.kind === "image" ? content.height : undefined) ?? positive(asset?.height);
  if (width && height) return closestRatio(width, height, allowed);

  const fallback = parseRatio(contentRatio) ?? parseRatio(asset?.ratio);
  return fallback ? closestRatio(fallback[0], fallback[1], allowed) : null;
}

/** 面板/@ 参数选择的来源语义：用户点具体比例即锁定，点 Auto 恢复自动跟随。 */
export function applyImageRatioChoice<T extends RatioSettings>(current: T, next: T): T {
  if (next.ratio === current.ratio) return next;
  return { ...next, ratioSource: next.ratio === "Auto" ? "default" : "user" };
}

/** 参考图/模型变化后的比例收敛；不需要写入时返回 null。 */
export function reconcileReferenceImageRatio<T extends RatioSettings>(
  settings: T,
  inferred: string | null,
  allowedRatios: readonly string[],
): T | null {
  const allowed = allowedRatios.filter((ratio) => ratio !== "Auto" && parseRatio(ratio));
  if (settings.ratioSource === "user") {
    if (settings.ratio === "Auto" || allowed.includes(settings.ratio)) return null;
    return { ...settings, ratio: "Auto", ratioSource: "default" };
  }
  if (inferred) {
    if (settings.ratio === inferred && settings.ratioSource === "reference") return null;
    return { ...settings, ratio: inferred, ratioSource: "reference" };
  }
  if (settings.ratioSource === "reference") {
    return { ...settings, ratio: "Auto", ratioSource: "default" };
  }
  return null;
}
