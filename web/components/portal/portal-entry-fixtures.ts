import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { IMAGE_ASSET_PRESETS } from "@/lib/zhiying/image-asset-draft";

/** 官方示例流程：AI 图片素材（人物/场景资产图），进画布即带提示词可生成。 */
function imageAssetFlowAction(presetId: string): PortalAction {
  return { type: "route", ref: `/canvas?flow=${encodeURIComponent(`image-assets:${presetId}`)}` };
}

export type PortalEntryCardModel = Pick<ShowcaseBanner, "id" | "title" | "imageAssetId" | "videoAssetId" | "deliveryUrl" | "action"> & {
  description?: string;
  posterSrc?: string;
  previewSrc?: string;
};

const localAction: PortalAction = { type: "route", ref: "/canvas" };

// These filenames are copied from the user's ignored image_tmp input into the
// ignored public fixture directory for local visual calibration. When absent,
// server-provided Banner media remains the visual fallback.
const localEntryFixtures: PortalEntryCardModel[] = [
  {
    id: "fixture-retake",
    title: "片段重拍",
    description: "锚点锁定重拍，专业级可控编辑",
    imageAssetId: "",
    posterSrc: "/portal-fixtures/entry/segment-retake.webp",
    previewSrc: "/portal-fixtures/entry/segment-retake.webm",
    action: localAction,
  },
  {
    id: "fixture-dreamcore",
    title: "梦核美学",
    description: "以参考画面延展统一氛围",
    imageAssetId: "",
    posterSrc: "/portal-fixtures/entry/dreamcore.webp",
    action: localAction,
  },
  {
    id: "fixture-commerce",
    title: "电商出海",
    description: "素材重组为更清晰的商品表达",
    imageAssetId: "",
    posterSrc: "/portal-fixtures/entry/commerce.webp",
    action: localAction,
  },
  {
    id: "image-assets-character",
    title: "AI 图片素材 · 人物资产图",
    description: IMAGE_ASSET_PRESETS[0].description,
    imageAssetId: "",
    action: imageAssetFlowAction(IMAGE_ASSET_PRESETS[0].id),
  },
];

export function buildPortalEntryCards(banners: ShowcaseBanner[]) {
  const cards = banners.slice(0, 6).map<PortalEntryCardModel>((banner) => ({
    ...banner,
    description: entryDescription(banner.id),
  }));
  const retakeIndex = cards.findIndex((banner) => banner.id === "ban_clip");
  if (retakeIndex >= 0) cards[retakeIndex] = { ...localEntryFixtures[0] };
  const localFillers = localEntryFixtures.slice(retakeIndex >= 0 ? 1 : 0);
  return [...cards, ...localFillers].slice(0, 6);
}

function entryDescription(id: string) {
  return ({
    ban_director: "复杂构图与机位，一张画布展开",
    ban_clip: "锚点锁定重拍，专业级可控编辑",
    ban_frame: "智能提取参考内容的关键亮点",
    ban_consist: "角色形象与镜头风格稳定复用",
  })[id];
}
