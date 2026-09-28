/**
 * LibTV 1.5「爆款预设」静态注册表（Top8）+ 预设 → 设定器参数草稿。
 * 数据静态注册、单一文件出口；admin 管理面后置（task_plan Context）。
 * 分节结构与 prompt 组装在 script-doc.ts。
 */

export interface ScriptPreset {
  id: string;
  /** 题材名（chip 文案）。 */
  title: string;
  /** 一句话卖点（列表副文案）。 */
  tagline: string;
  /** 预览圆盘渐变（tailwind 类）。 */
  tint: string;
  /** 默认参数草稿（设定器确认前可改）。 */
  audience: string;
  protagonist: string;
  era: string;
  hooks: string;
  artStyle: string;
  episodes: number;
}

/** 短剧爆款预设 Top8（LibTV 对齐）。 */
export const SCRIPT_PRESET_TOP8: ScriptPreset[] = [
  {
    id: "xuanhuan-nixi",
    title: "玄幻修仙逆袭",
    tagline: "废柴觉醒，越阶反杀一路封神",
    tint: "from-violet-500/80 to-indigo-500/80",
    audience: "18-30 岁男性向爽文受众",
    protagonist: "被贬下界的天才修士，隐忍腹黑、杀伐果断",
    era: "架空玄幻大陆，宗门林立",
    hooks: "开局被逐出师门→意外觉醒神体→越阶打脸→身世之谜揭晓",
    artStyle: "国风玄幻、高饱和法术特效",
    episodes: 24,
  },
  {
    id: "zhichang-chengzhang",
    title: "现实职场成长",
    tagline: "底层打工人一路升职开挂",
    tint: "from-sky-500/80 to-cyan-500/80",
    audience: "22-35 岁都市白领",
    protagonist: "被裁员触底的小职员，清醒务实",
    era: "当代一线城市",
    hooks: "职场被踩→凭实力翻盘→商战博弈→登顶管理层",
    artStyle: "都市写实、冷色调高级感",
    episodes: 20,
  },
  {
    id: "moshi-jijian",
    title: "末世生存基建",
    tagline: "废土囤货种田，建基地称王",
    tint: "from-emerald-600/80 to-lime-500/80",
    audience: "末日生存/种田流爱好者",
    protagonist: "重生回灾变前的生存专家，冷静有规划",
    era: "近未来末世废土",
    hooks: "提前囤货→灾变降临→组建小队→基地基建对抗尸潮",
    artStyle: "末世废土、写实工业风",
    episodes: 24,
  },
  {
    id: "guochao-feiyi",
    title: "非遗国潮视觉",
    tagline: "千年技艺觉醒，文化血脉觉醒",
    tint: "from-rose-500/80 to-amber-500/80",
    audience: "国风文化爱好者、年轻女性受众",
    protagonist: "非遗传承人后代，重生回技艺没落前",
    era: "古今交错：传统工艺 × 现代都市",
    hooks: "技艺被轻视→一件作品惊艳全网→文化断层危机→传承振兴",
    artStyle: "国潮美学、工笔重彩、高质感特写",
    episodes: 16,
  },
  {
    id: "gudai-tianchong",
    title: "古代女频甜宠",
    tagline: "先婚后爱，双向奔赴甜到齁",
    tint: "from-pink-400/80 to-rose-400/80",
    audience: "18-30 岁女性向甜宠受众",
    protagonist: "将门嫡女 / 商户庶女，清醒聪慧不当冤种",
    era: "架空古代王朝",
    hooks: "替嫁冲喜→先婚后爱→联手破局→身份反转双强合璧",
    artStyle: "古风唯美、柔光滤镜、服化道精致",
    episodes: 24,
  },
  {
    id: "dushi-guaitan",
    title: "都市怪谈悬疑",
    tagline: "午夜都市传说，每集一个反转",
    tint: "from-slate-600/80 to-zinc-700/80",
    audience: "悬疑惊悚爱好者、推理向受众",
    protagonist: "能看见诡异之物的调查者，白天普通人夜晚入局",
    era: "当代都市暗面",
    hooks: "离奇案件→诡异规则→抽丝剥茧→真相细思极恐",
    artStyle: "都市悬疑、低饱和阴郁色调",
    episodes: 12,
  },
  {
    id: "chongsheng-fuchou",
    title: "重生复仇爽剧",
    tagline: "重生归来，欠我的都要还",
    tint: "from-red-600/80 to-orange-500/80",
    audience: "女性向复仇爽剧受众",
    protagonist: "被至亲背叛身亡，重生回一切发生前",
    era: "当代都市豪门",
    hooks: "含冤而死→重生布局→逐个清算→身份暴露绝地反杀",
    artStyle: "豪门商战、冷艳高级感",
    episodes: 24,
  },
  {
    id: "xianmen-tuanchong",
    title: "仙门团宠日常",
    tagline: "全员偏宠的小师妹修仙日常",
    tint: "from-teal-400/80 to-sky-400/80",
    audience: "女性向轻喜治愈受众",
    protagonist: "全宗门最小的师妹，团宠本宠、灵气爆棚",
    era: "架空仙侠世界",
    hooks: "入门被嫌→全员真香→团宠日常→危机时刻集体护短",
    artStyle: "仙侠轻喜、明快国风、Q 版可爱元素",
    episodes: 20,
  },
];

/** 设定器可编辑参数（预设默认值 → 用户改写后提交）。 */
export interface ScriptPresetDraft {
  audience: string;
  protagonist: string;
  era: string;
  hooks: string;
  artStyle: string;
  episodes: number;
}

export function presetById(id: string): ScriptPreset | undefined {
  return SCRIPT_PRESET_TOP8.find((preset) => preset.id === id);
}

/** 预设 → 设定器参数草稿（浅拷贝独立，不污染注册表）。 */
export function draftFromPreset(preset: ScriptPreset): ScriptPresetDraft {
  return {
    audience: preset.audience,
    protagonist: preset.protagonist,
    era: preset.era,
    hooks: preset.hooks,
    artStyle: preset.artStyle,
    episodes: preset.episodes,
  };
}
