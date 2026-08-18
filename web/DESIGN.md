---
name: 知影 Zhiying
description: 影视/短剧创作工作台——高级黑单色系，界面是暗房，内容是唯一的光
colors:
  ink-light: "#f2f2f3"
  ink-dark: "#17181a"
  surface-app: "#171717"
  surface-canvas: "#141414"
  surface-canvas-deep: "#111214"
  surface-panel: "#18191b"
  surface-card: "#1b1b1b"
  surface-input: "#212121"
  surface-popover: "#1d1d20"
  surface-toolbar: "#262626"
  border-strong: "#363636"
  text-primary: "#f7f7f7"
  text-secondary: "#d2d4d8"
  text-tertiary: "#9ca0a8"
  text-aa-floor: "#8f95a0"
  amber-credits: "#ffd76f"
  error: "#f87171"
  paper-light: "#f3f0eb"
  paper-card: "#fbfaf8"
  paper-ink: "#202328"
typography:
  display:
    fontFamily: "Pretendard Variable, system-ui, sans-serif"
    fontWeight: 900
  body:
    fontFamily: "Pretendard Variable, system-ui, sans-serif"
    fontSize: "14px"
    lineHeight: 1.7
  label:
    fontFamily: "Pretendard Variable, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  mono:
    fontFamily: "Geist Mono, monospace"
    fontSize: "11px"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary-dark:
    backgroundColor: "{colors.ink-light}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  button-primary-light:
    backgroundColor: "{colors.paper-ink}"
    textColor: "{colors.paper-card}"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  chip-filter:
    backgroundColor: "rgba(255,255,255,0.06)"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.pill}"
    padding: "8px 14px"
  card-work:
    backgroundColor: "{colors.surface-card}"
    rounded: "{rounded.md}"
    padding: "12px"
  input-dark:
    backgroundColor: "{colors.surface-input}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
---

# Design System: 知影 Zhiying

## Overview

**Creative North Star: "The Darkroom（暗房）"**

灯光全给内容，界面退成黑色机架。知影的全部界面都是一间暗房：深色工作台不是"深色主题"，而是产品身份本身——用户在这里显影影片，工具必须安静。整套系统只有一个色相（无彩黑白灰）、一种强调方式（极色反转：暗底上白底黑字，亮底上黑底白字）、一处例外（琥珀色只属于积分/活动）。拥挤的创作工具行业里，"高级黑 + 单色"就是知影的可识别性。

密度的哲学是"仪表盘式紧凑、影院式留白"：画布和后台是高密度操作面（11-14px 信息字号、紧 8px 节奏）；门户与认证页是低密度叙事面（大圆角、松 16-24px 节奏、字重 900 的展示字）。

**Key Characteristics:**
- 单色系零饱和：无紫/蓝 AI 渐变、无玻璃拟态泛用、无渐变文字
- 强调 = 极色反转，不是加色
- 深色表面永不纯黑（#111214–#262626 分层），阴影染墨色而非纯黑
- 圆角三档制（8/12/16px）+ 胶囊，控件跟随档位不发明新值
- 图标只用 lucide 线性族，禁 emoji

## Colors

调性：无彩单色阶梯 + 一个受控的琥珀例外。

### Primary
- **Ink Light（反转墨）**（#f2f2f3）：暗底上的主按钮/主 CTA 底色，"暗房里的灯"。
- **Ink Dark**（#17181a）：白底按钮上的文字，以及亮色页主按钮底色。

### Secondary
- **Amber Credits（积分琥珀）**（#ffd76f）：唯一例外色。只出现在积分余额、活动倒计时、公告标签；以 15% 透明底 + 琥珀字的胶囊形式出现，从不满铺。

### Neutral
- **Surface 阶梯**：app #171717 → canvas #141414 → deep #111214 → panel #18191b → card #1b1b1b → input #212121 → popover #1d1d20 → toolbar #262626；层级靠这 8 档表面表达，不靠阴影。
- **Text 阶梯**：primary #f7f7f7 → secondary #d2d4d8 → tertiary #9ca0a8 → AA floor #8f95a0。
- **Border**：弱边 white/10，强边 #363636。
- **Error**（#f87171）：仅失败态；发送/主按钮不得使用红色（与错误语义撞色）。
- **亮色面**（认证/法务）：paper #f3f0eb、card #fbfaf8、ink #202328——同一无彩系的底片反转。

### Named Rules
**The One Ink Rule.** 全屏至多一处极色反转 CTA；琥珀 ≤10% 屏面占比。出现第二个饱和色时，系统即失效。

**The AA Floor Rule.** 次要文字不得比 #8f95a0 更暗（对 #18191b ≈ 5.8:1）。灰阶可以更亮，不能更暗。

## Typography

**Display/Body Font:** Pretendard Variable（自托管，`--font-sans`）
**Mono Font:** Geist Mono（`--font-geist-mono`，UUID/耗时/代码）

**Character:** Pretendard 的 900 字重承担品牌重量（中文黑体大字紧凑有力），正文回到 400-600 保持安静；等宽只出现在"机器数据"上，形成人/机两种声音。

### Hierarchy
- **Display**（900，28-32px，-0.07em）：认证页标题、门户区块题。
- **Headline**（600，20px）：门户 section 标题。
- **Title**（600-700，13-14px）：卡片/节点标题。
- **Body**（400-500，13-14px，1.7 行高）：正文与聊天内容。
- **Label**（600，12px，可 uppercase + 0.18em tracking）：eyebrow、表头。
- **Micro**（500-600，10-11px）：时间戳、指标——仅辅助信息，禁用于正文。

## Layout

- 门户：`max-w-[1480px]` 内容列 + 左侧 icon 侧栏（md+）/顶栏（lg+）；区块间距 64px 级。
- 画布：三栏 dock（资产 280px / 画布 flex / Agent 352px），面板宽可拖拽并 localStorage 持久化；**画布列永不为 0**——<1024px 侧栏隐藏，交给移动 Sheet。
- 后台：左 224px 侧栏（四组导航）+ 内容 `p-6`，表格横向滚动承载长 UUID。
- 节奏：紧凑面 8px 基、叙事面 16-24px 基；组件内 gap 一律用 gap-* 不用 space-*。

## Elevation & Depth

暗房不投影：**深度 = 表面阶梯**（8 档中性面）。阴影只在两处出现——悬浮工具栏/弹层的墨色染色投影（`rgba(0,0,0,0.28-0.4)`，从不用纯黑大影）与门户卡片的极浅抬升。backdrop-blur 仅限悬浮件，不做玻璃拟态面板。

**The Flat-By-Default Rule.** 静止表面零阴影；阴影是"悬浮"这个状态的证据，不是装饰。

## Shapes

圆角三档制：**8px**（输入/小按钮/菜单项）→ **12px**（卡片/工具栏/面板浮岛）→ **16px**（弹窗/大容器/叙事卡）→ **pill**（chips/筛选/头像）。同层级组件必须同档；禁止发明中间值（10/14/18px 不得新增）。

## Components

### Buttons
- **Shape:** 12px 圆角（大）/ 8px（小图标钮）。
- **Primary（暗底）:** ink-light 底 + ink-dark 字；hover 90% 透明度，active scale 0.96。
- **Primary（亮底）:** 反转。**Ghost:** 透明底 + white/10 hover。
- **Focus:** `focus-visible:ring-2 ring-white/60`，全站统一；图标钮一律带 aria-label。

### Chips
胶囊、white/[0.06] 底、white/55 字；激活态 = 品牌极色反转或 white/14 底。mention chip 附 16px 命中区删除钮。

### Cards
12px 圆角、surface-card 底、white/10 边；hover 仅边框提亮 + `-translate-y-0.5`，不放大阴影。媒体卡 16px。

### Inputs
surface-input 底、8px 圆角、无边框线，focus 边框 white/40；placeholder 用 #8a8a8a（AA floor 以上）。

### Navigation
门户 icon 侧栏（collapsed 生态）+ 移动 44px 顶栏；后台四组侧栏可折叠（localStorage），移动走 Sheet。

### Canvas Node（签名组件）
节点卡：surface-node 底 + 类型色端口点（11 色相已去重）+ counter-scale 标题（任意缩放不漂移）；选中 = 端口色 20% ring，不是描边加粗。

## Do's and Don'ts

### Do:
- **Do** 新表面从 8 档 surface 阶梯取值，不新造 hex。
- **Do** 次要文字停在 #8f95a0 或更亮（AA Floor Rule）。
- **Do** 动效用 `--ease-out-quint` / `--ease-portal`，150-500ms，带 `motion-reduce` 降级。
- **Do** 图标统一 lucide 线性族、1.5-2 描边。
- **Do** 加载/空/错三态齐全，文案诚实（"资产加载失败"优于假图）。

### Don't:
- **Don't** 引入第二个饱和强调色或紫/蓝渐变（One Ink Rule）。
- **Don't** 渐变文字、玻璃拟态面板、bounce/elastic 缓动。
- **Don't** emoji 当图标；红只属于错误态。
- **Don't** 渲染无行为的控件——没接通就隐藏或禁用（No-Fake-Control）。
- **Don't** 10px 以下字号承载需要阅读的内容。
