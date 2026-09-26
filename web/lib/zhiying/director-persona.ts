/**
 * LibTV 1.5「导演分身」：Agent 面人格预设注册表 + 快捷动作。
 * 纯前端预设（不进后端、不建第二个 Agent）：选中人格只作为提交文本前缀注入，
 * 快捷动作走既有 onSubmit → Agent 会话 → workspace ops 链路。
 */

export type DirectorPersona = {
  id: string;
  /** 选择器与 chip 上的人名。 */
  name: string;
  /** 圆形头像字形（emoji 单字）。 */
  avatar: string;
  /** 选择面板里的风格一句话。 */
  styleNote: string;
  /** 注入提交文本前的人格指令；空串 = 不注入（auto 自适应）。 */
  prompt: string;
};

export const DIRECTOR_AUTO_ID = "auto";

export const DIRECTOR_PERSONAS: readonly DirectorPersona[] = [
  { id: DIRECTOR_AUTO_ID, name: "自动", avatar: "🎬", styleNote: "不设人格，按任务自适应", prompt: "" },
  {
    id: "narrative", name: "叙事导演", avatar: "📖", styleNote: "剧作结构与情绪节拍优先",
    prompt: "【导演人格·叙事导演】以剧作结构与情绪节拍组织回答：先讲清戏剧目的与人物动机，再给镜头方案。",
  },
  {
    id: "visual", name: "视觉导演", avatar: "🎞️", styleNote: "镜头语言与光影构图优先",
    prompt: "【导演人格·视觉导演】以景别、运镜、光影与构图组织回答：给出的镜头方案须可直接落成生成提示词。",
  },
  {
    id: "commercial", name: "商业导演", avatar: "🎯", styleNote: "开场钩子与节奏卖点优先",
    prompt: "【导演人格·商业导演】以留存与转化组织回答：强开场钩子、密节奏、卖点前置，分镜服务于传播。",
  },
  {
    id: "manju", name: "漫剧导演", avatar: "💬", styleNote: "分格节奏与漫剧语感",
    prompt: "【导演人格·漫剧导演】以漫剧分格与对白节奏组织回答：画面描述偏平面构图与高可读剪影。",
  },
];

/** 快捷动作（LibTV 剧本链 pills）：draftPrefix 填入 composer，用户可补一句再发送；非空草稿点击则直接随文本提交。 */
export type DirectorQuickAction = {
  id: string;
  label: string;
  /** 填入草稿的指令前缀，结尾冒号后接用户输入或直接发送。 */
  draftPrefix: string;
};

export const DIRECTOR_QUICK_ACTIONS: readonly DirectorQuickAction[] = [
  {
    id: "polish-shot-language",
    label: "优化镜头语言",
    draftPrefix: "优化镜头语言：",
  },
  {
    id: "one-line-storyboard",
    label: "一句话生成分镜",
    draftPrefix: "一句话生成分镜：",
  },
];

export function directorPersonaById(id: string | null | undefined): DirectorPersona {
  return DIRECTOR_PERSONAS.find((persona) => persona.id === id) ?? DIRECTOR_PERSONAS[0];
}

/** 人格前缀注入：auto 原样返回；人格行放最前，mention 前缀与用户文本保持原有顺序。 */
export function withDirectorPersona(text: string, personaId: string | null | undefined): string {
  const persona = directorPersonaById(personaId);
  return persona.prompt ? `${persona.prompt}\n${text}` : text;
}
