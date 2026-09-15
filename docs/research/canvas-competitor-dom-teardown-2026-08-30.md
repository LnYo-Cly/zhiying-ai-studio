# 竞品画布 DOM 实测拆解 — LibTV / Neowow（2026-08-30）

> 方法：登录态 Chrome DevTools MCP，直接读取运行时 DOM / CSSOM / React Fiber。
> 与 `competitor-evidence/{libtv,neowow}/2026-08-30/`（截图证据）互补：那边是**看到什么**，这边是**精确到像素和变量名的规格**。
> 采集页：`liblib.tv/canvas?spaceId=6950175&projectId=0d81ab0e…` · `neowow.cn/workflow?sessionId=2093984610956054528`
> 副作用声明：两边各创建过测试节点用于解剖，**采集后已全部删除，画布恢复 0 节点**。

## 0. 覆盖度与缺口（先说没做的）

| 已覆盖 | 未覆盖 |
| --- | --- |
| LibTV 20 个 nodeTypes 注册表 | 节点**生成中 / 失败**态（需触发真实生成、消耗竞品额度——**待用户授权**） |
| LibTV 7 个节点完整 DOM 解剖（空态 + 完成态） | 多选包络 / 框选 / group 容器：LibTV 侧输入通道受限未采成（§20.1）；行为规格已由 basketikun 源码读解结清（§20.2 → infinite-canvas-behavior-source-read-2026-08-31.md） |
| Neowow 9 个节点规格 + 真实工程《王king》53 节点（§14） | |
| 两家画布菜单 + 节点右键菜单 | |
| `脚本›` `素材库›` 子菜单真实 hover（§15，08-31 补） | |
| 左侧 explorer / 故事板视图 DOM（§16–18，08-31 补） | |
| `canvas-light:` 触发条件与完整 token（§19，08-31 补） | |
| 完整 CSS token 体系 | |
| Composer / Handle / Agent 面板架构 | |
| **自定义光标 + 画布模式状态机**（§9–10） | |
| **32 节点真实工程数据模型 + edge 规格**（§11）+ 文本节点分镜内容解剖（§16.3） | |

---

## 1. 技术底座

| | LibTV | Neowow |
| --- | --- | --- |
| 框架 | Next.js + Turbopack | Vue 3 + Vite |
| 画布引擎 | **React Flow / @xyflow** | **Vue Flow** |
| 样式 | **Tailwind v4**（`z-(--z-panel)` 变量语法） | BEM 语义类 + Vue SFC scoped |
| AI 面板 | **Mantine Drawer** 套 **CopilotKit** | 自研 |
| 富文本 | `.ChatRichInput-editor` 自研（**非 TipTap/ProseMirror**） | — |
| CSS 变量数 | **2321** | 206 |
| 品牌色 | 青 `#09caf5` | 靛蓝 `#6366f1` |
| 字体 | 系统栈 + Inter + PingFang SC | Poppins（+5 套展示字体） |

CopilotKit 的集成方式**没有 fork**，用 Tailwind 任意后代选择器从外部覆写：

```
.canvas-agent-drawer-chat
  [&_.copilotKitChat]:!h-full
  [&_.copilotKitInputContainer]:!pb-3
  [&_.copilotKitInputContainer-no-padding]:!pb-0
```

---

## 2. LibTV 节点系统

### 2.1 nodeTypes 注册表（React Fiber 直读，20 个）

```
菜单可见(9)  text · image · video · audio · script
             storyboard(导演台) · shot-breakdown(逐帧拉片)
             material-style · material-lens(素材库›)

未在菜单(11) custom · temp · group · reference · script-v2
             video-story · video_group · video-clip
             space-scene-720 · director-console-3d
```

- 命名不一致：`video_group` 用下划线，其余 kebab-case —— 技术债痕迹。
- `script` 与 `script-v2` 并存 → 脚本节点有两代未收敛。
- `space-scene-720` 疑为 720° 全景场景，菜单未暴露。

### 2.2 画布配置（Fiber props）

```
snapToGrid : true          snapGrid : [12, 12]
minZoom    : 0.1           maxZoom  : 8
edgeTypes  : ["default"]   仅一种边类型
defaultEdgeOptions : { style: { stroke: "var(--canvas-edge)", strokeWidth: 2 } }
```

### 2.3 节点规格实测

| 菜单名 | rfType | ID 前缀 | 尺寸 | body bg | radius | Composer |
| --- | --- | --- | --- | --- | --- | --- |
| 文本 | `text` | `t-` | 350×350 | #262626 | 12px | 660×150 |
| 图片 | `image` | `i-` | **622×350** | #262626 | 12px | 660×192 |
| 视频 | `video` | `v-` | **622×350** | #262626 | 12px | 660×192 |
| 智能剪辑 | `video-clip` | `v-` | 350×350 | #262626 | 12px | 660×192 |
| 音频 | `audio` | `a-` | 350×350 | #262626 | 12px | 660×188 |
| 导演台 | `director-console-3d` | `n-` | 350×466 | **#212121** | **16px** | **384×104**（居中） |
| 逐帧拉片 | `shot-breakdown` | `b-` | 320×389 | **#242424** | **16px** | **无** |

ID 格式：`{类型前缀}-{10位随机}`，如 `i-TCeeA9d2PJ`。

**上表是空态尺寸——有内容后会变**（§11 真实工程实测）：

```
image 空态   622×350   →  上传后 350×500 / 生成后 350×525
body bg 空态 #262626   →  有内容 #171717（= --bg-canvas）
```

**两类节点范式**：

- **生成型**（text/image/video/video-clip/audio）：radius 12px + 框外 660px Composer，UI 在框外。
- **应用型**（导演台/逐帧拉片）：radius 16px + 无标准 Composer，UI 全在框内，是表单/入口。

### 2.4 节点解剖（双浮层架构）★

```
.react-flow__node-image                      622×350, z-index:1000
└── .node-shell.relative
    ├── .node-floating-ui                    ← ① 框外标题（节点上方 24px）
    │   absolute left-0 origin-bottom-left
    │   transition-[transform,opacity] duration-150 ease-out
    │   └── [14×14 图标] + span.text-[13px].cursor-text  "图片节点 1"
    │
    ├── .group.overflow-visible.rounded-xl   ← ② 节点主体（纯内容）
    │   bg #262626 / radius 12px / border 0.8px #a8a8a8(选中)
    │   ├── .react-flow__handle-left  0×0（隐藏）→ 内含 20×20 SVG
    │   ├── 空态：[90×90 插图] + "尝试：" + 建议按钮组
    │   │        button: h-36 rounded-lg px-3 py-2 text-sm
    │   │                hover:bg-canvas-controls-hover
    │   └── .react-flow__handle-right 0×0（隐藏）
    │
    └── .node-floating-ui                    ← ③ 框外 Composer
        nodrag nowheel nopan
        absolute -bottom-4 left-1/2 -translate-x-1/2 translate-y-full z-20
        min-w-[660px] max-w-[660px]          ← 比节点宽 38px，故意溢出
```

**关键**：标题和参数面板**都不在节点框内**，靠 `opacity/transform` 在选中时淡入。所以缩到 10% 看大工程时，画布上只剩纯图像，不是一堆表单。`nowheel` 尤其重要——否则 Composer 内滚动会缩放画布。

### 2.5 Composer 内部规格（660×192）

```
容器 .bg-panel-background rounded-2xl border-hair border-border-muted
     shadow-[0px_4px_10px_0px_rgba(0,0,0,0.12)]   p-2 gap-2

行1 (30px) chip 行：参考 / 标记 / 风格
    rounded-full px-2 py-1 · 54×26 · bg white/5 · text-xs #919191
行2 (96px) prompt 区 rounded-xl p-2 min-h-20
    placeholder: text-sm leading-[1.8] #525252
行3 (32px) [模型 114px shrink-[2] max-w-[180px]] │ [参数 200px] │ [图标×N] [发送]
    分隔线: bg-border-default h-3.5 w-px self-center
    发送:   bg-btn-invert-bg(白) rounded-xl
            hover:brightness-110 active:brightness-95
行4        分隔线 border-t-hair -mx-2 + "高级设置"(12px bold #919191)
           折叠动画: transition-[margin] duration-200 -mt-2
```

值得抄的三个细节：

1. 发送按钮用 `brightness()` 而非换色——白底按钮改亮度永远协调。
2. 模型选择器 `shrink-[2] max-w-[180px]`——空间不足时模型名以 2 倍速率先被压缩，参数行保持完整。
3. 分隔线用 `h-3.5 w-px self-center`（14px 竖线居中）而非 border，不撑满行高。

### 2.6 各节点差异化内容

| 节点 | 建议 chips（"尝试："） | 模型 | 参数摘要 | 独有开关 |
| --- | --- | --- | --- | --- |
| 文本 | 自己编写内容 / 文生视频 / 图片反推提示词 / 文字生音乐 | GVLM 3.1 | — | — |
| 图片 | 图生图 / 图片高清 / 参考 / 标记 / 风格 | Lib Image | `16:9 · 标准画质 · 2K · 1张` | 智能引用 AutoLink |
| 视频 | 5分钟超长视频 / 首尾帧 / 首帧 / 参考 / 标记 / 特效 / 角色库 / 运镜 | 2.0 · 文生视频 | `16:9 · 720P · 5s · 1个` | 联网搜索 · 自动校验素材 · AutoLink |
| 智能剪辑 | 讲解视频 / 批量广告 / 口播视频 / 素材混剪 / 参考 | 默认模式 | `16:9 · 720P · 30s` | — |
| 音频 | 音频生视频 / 参考 | Seed Audio 1.0 | `中文 · 24k · wav` + `0/2000` | 语速 / 声调 / 音量 |
| 逐帧拉片 | （表单）视频素材 + 拆解维度：分镜/动态/音乐 | SD 2.5 | — | 「开始拉片」 |

**依赖未满足文案**：智能剪辑空态显示「空空如也，请连接视频节点后操作」——值得抄的前置依赖提示。

---

## 3. Neowow 节点系统

| 菜单名 | vfType | body class | 尺寸 |
| --- | --- | --- | --- |
| 文本 | `text` | `node-text` | 280×280 |
| 图片生成 | `image` | `node-generation` | 280×280 |
| 视频生成 | `video` | `node-generation` | **498×280** |
| 音频生成 | `audio` | `node-generation` | 280×280 |
| 图层编辑 | `image` | `node-imageLayerEdit` | 280×280 |
| 媒体上传 | `image` | `node-imageLayerEdit` | 280×280 |
| 视频合成 | `videoComposition` | `node-composition` | 280×286 |
| 导演台 | `sceneComposer` | `node-sceneComposer` | 280×286 |
| 3D World | `worldModel` | `node-worldModel` | **498×287**（带 Beta 标） |

- **二级结构**：`vfType` + `body variant class`。同一个 `image` 类型可配 `node-generation` 或 `node-imageLayerEdit`。LibTV 是一 rfType 一组件，Neowow 更省组件但语义更绕。
- 统一 radius **16px**、bg `#18181b @ 80%`（半透明，透出点阵）。
- 尺寸只有 3 档：280×280 / 498×280 / 280×286。

### 3.1 节点悬浮工具条（Vue Flow NodeToolbar）

```
.vue-flow__node-toolbar  z-index 1001
内容：快捷提示词 │ Neo-G 3 Flash Preview │ 2/3000词元
```

**Neowow 把模型选择器放在节点工具条**，LibTV 放在框外 Composer 里。

### 3.2 Neo-G 模型档位（成本透明化）

```
Neo-G 3 Flash Preview   ✓   2/3000 词元
Neo-G 3.1 Flash Lite        1/3000 词元
Neo-G 3.1 Pro Preview       9/3000 词元
Neo-G 5.5                  25/1000 词元      ← 比 Flash 贵 ~37×
```

每档直接标注词元消耗，用户选模型时即见成本。

---

## 4. Handle 设计：两家的核心分歧

| | LibTV | Neowow |
| --- | --- | --- |
| 视觉 | **0×0 完全隐藏**（悬浮才显 20×20 SVG） | **常驻 `＋`**（`.handle-plus` 22×22） |
| 点击热区 | 无独立 hitbox | **`.handle-hitbox` 68.4×68.4**，视觉的 2.3× |
| 心智模型 | 「连线」——需理解 DAG | 「**点 ＋ 继续生成下一步**」——不需理解 DAG |

Neowow 把连接点重定义成「下一步」按钮，且用 68px 热区吃 Fitts 定律红利。这与它整体面向新手的调性一致（大空态引导、吉祥物气泡、40px 宽松菜单行高）。

**两家共同缺陷**：连续创建节点**不做位置偏移**，全部堆在同一坐标（LibTV `translate(768px,336px)` ×7，Neowow `translate(770px,200px)` ×8）。我们不该抄这个。

---

## 5. 菜单体系

### 5.1 画布双击菜单

| | LibTV | Neowow |
| --- | --- | --- |
| 容器 | `rounded-2xl p-2 gap-1` **196px** | `.context-menu` radius 14px p 6px **131px** |
| 背景 | #262626 实色 | `rgba(24,24,27,.98)` |
| 边框 | `border-hair` **0.8px** #363636 | **0.8px** rgba(255,255,255,.08) |
| 模糊 | **backdrop-blur-[32px]** | 无 |
| 阴影 | **双层** `0 8px 32px/.15` + `0 2px 8px/.10` | 无 |
| 行高 | **32px** | **40px** |
| 项圆角 | 8px | 10px |
| z-index | **400**（语义 `--z-panel`） | 1000（魔法数字） |

两家都用 **0.8px 发丝边框**。LibTV 有 blur + 双层阴影 → 明确浮起；Neowow 无 → 贴在画布上。

### 5.2 节点右键菜单

```
LibTV   196px · z-401 · 无 blur · 行高 32px
        保存到我的资产 · 创建主体 · 复制节点 ⌘C · 创建副本 ⌘D
        粘贴 ⌘V · 删除 ⌘⌫ · 复制到剪贴板

Neowow  .node-context-menu · z-9999
        保存到素材库 · 修改节点名称 F2 · 复制节点 ⌘/ctrl+C · 创建副本 ⌘/ctrl+D
        打组（单节点） · 粘贴 ⌘/ctrl+V · 删除 ⌫ · 刷新画布
```

- LibTV 独有「**创建主体**」——从节点生成可复用的角色/物体一致性参考，对应真实工程里的「角色设定」组。
- Neowow 独有「**F2 重命名**」「**打组**」「刷新画布」。
- 快捷键写法：Neowow 跨平台 `⌘/ctrl +`，LibTV 只写 mac `⌘`。

### 5.3 Badge 规格（LibTV，可直接照搬）

```
Beta  bg-canvas-controls-active rounded px-1.5 py-0.5 text-[10px] leading-3 opacity-60
      → white/15 底 · 4px 圆角 · 10px 字 · 整体 60% 不透明
NEW   rounded px-1.5 py-0.5 text-[10px] font-bold uppercase leading-3
      bg-[#3CB5CC40] text-[#5DDCFF]
      canvas-light:bg-[#3CB5CC1A] canvas-light:text-[#05A3C5]
```

---

## 6. LibTV 设计 Token（三层）

```
① Primitive  --nt-{neutral,cyan,blue,purple,pink,green,red,yellow,orange}-{100..1000}
② Semantic   --nt-bg-{body:#161616, float:#242424, overlay:white-6%}
             --nt-text-{default,secondary:60%,tertiary:30%}
             --nt-border-neutral-{l1:8%, l2:12%, l3:16%}
③ Component  --canvas-*   ← 画布专属，最有参考价值
```

### `--canvas-*` 完整清单

```
背景   --canvas-bg:#141414              --canvas-bg-dot:#474747
节点   --canvas-node-bg:#191e26         ← 蓝调(218°)，比画布偏冷，浮出而不刺眼
       --canvas-node-border:#363636     --canvas-node-border-selected:#a8a8a8
连线   --canvas-edge:#86909c → hover:#c0c8d0 → selected:#e0e4e8   ← 三态渐亮
接口   --canvas-handle:#86909c          --canvas-handle-bg:#1e1e1ee6
组     --canvas-group-bg:#ffffff1a      --canvas-group-border:#ffffff1a  ← 白10%叠加
选区   --canvas-selection-bg:#ffffff0f
控件   --canvas-controls-{bg:#262626, border:#363636, hover:white-10%,
                          active:white-15%, text:#fff, text-muted:#919191, icon:#ffffffd9}
主按钮 --canvas-primary-btn-bg:#ffffffe6   --canvas-primary-btn-icon:#141414
小地图 --canvas-minimap-{bg:#1f1f1fe6, mask:#ffffff0a,
                         mask-stroke:#ffffff59, node:#525252}
阴影   --canvas-shadow-menu:     0 8px 32px #00000026, 0 2px 8px #0000001a
       --canvas-shadow-dropdown: 0 4px 10px #00000040, 0 2px 4px #0000004d
       --canvas-shadow-panel:    0 2px 5px #00000026        ← 三档，按浮起高度分级
```

### Z-index 语义栈

```
chrome 100 → sticky 200 → dropdown 300 → panel 400 → modal 500
→ overlay 600 → toast 700 → critical 800 → login-modal 2200 → notify 9999
```

### 两个自定义 variant

- **`canvas-light:`** — 全站暗色，但**画布可单独切浅色**（做分镜/设计稿时白底更准）。每个画布组件都写了这个变体。
- **`motion-safe:`** — 尊重 `prefers-reduced-motion`，无障碍。

### Tailwind v4 theme

```
radius  sm 4 / md 6 / lg 8 / xl 12 / 2xl 16 / 3xl 24 / full
spacing 0 / 4 / 8 / 12 / 16 / 24 / 32
weight  400 / 500 / 600 / 700
leading tight 1.25 / snug 1.375 / normal 1.5 / relaxed 1.625
```

**技术债观察**：LibTV 存在三套画布背景变量并存（`--canvas-bg:#141414`、`--bg-canvas:#171717`、`--nt-bg-canvas:#1a1a1a`），以及老 liblib 紫调 token（`--color-background-secondary:#1c1d29`）未清理。设计系统正在迁移中，未收敛。

---

## 7. Agent 面板架构（LibTV）

```
Mantine Drawer (399px, push 布局挤压画布，非 overlay)
└── .canvas-agent-drawer-chat        ← 自有包装层，Tailwind 覆写 CopilotKit
    └── .copilotKitChat              ← CopilotKit 原生
        ├── Skill 卡片 = slash command
        │   /pixar-animated-ad-creator · /viral-video-replicator
        │   /neo-chinese-aesthetic-tvc · /hujinquanwuxia
        ├── 通知授权 banner
        └── .ChatRichInput-editor    ← 自研富文本（非 TipTap）
            text-[14px] leading-[24px] min-h-[4rem]
```

另观察到**协作跟随模式**（「正在跟随 / 取消 ESC / 按 ESC 退出」，`z-[305]` + `motion-safe:transition-opacity duration-200`）。

---

## 8. 对智影 canvas-node-ux-redesign 的结论

1. **节点双浮层（框外标题 + 框外 Composer）是必然，不是风格选择。** 两家独立收敛到同一答案。参数留在节点框内，缩放后画布就是一堆表单。
2. **抄 `--canvas-*` 组件级 token 层**，特别是 `--canvas-node-bg:#191e26`（节点比背景偏冷）和三档阴影分级。
3. **Handle 走 Neowow 路线**（常驻 `＋` + 68px 热区），我们的用户画像更接近新手；但视觉密度走 LibTV。
4. **Badge taxonomy 直接照搬** Beta/NEW/会员/模型版本四类，成本极低。
5. **创建位置偏移必须做** —— 两家都没做，是可直接超越的点。
6. **CopilotKit + Mantine Drawer** 是已验证的 Agent 侧栏方案，不必自研 runtime。
7. **前置依赖空态文案**（「请连接视频节点后操作」）和**模型档位标注词元成本**，两个低成本高感知的细节。
8. **自定义光标**（§9）成本极低、辨识度极高，且是可见性的功能性保证。
9. **`isStale` / `staleVersion` 陈旧机制**（§11）是 DAG 产品的骨架能力，我们大概率缺失。

---

## 9. 自定义光标（LibTV）★

画布空白区不用系统箭头，而是内联 SVG data URI：

```css
.react-flow__pane {
  cursor: url("data:image/svg+xml;utf8,<svg width='20' height='20'
               viewBox='0 0 24.2461 24.2729'>…</svg>") 3 2, default;
}
```

- **显示 20×20**，viewBox `24.2461 × 24.2729`（非整数 → 设计稿路径直接导出）
- **热点 `3 2`**，fallback `default`
- **三层构造**（这是可见性保证，不只是好看）：

```
外层 path   fill="none"  stroke="#ffffff"  stroke-width="1.3125"   ← 白描边
内层 path   fill="#181818"                                          ← 深灰实心
SVG filter  feGaussianBlur stdDeviation="0.875"
            feOffset dy="1.75"
            feColorMatrix alpha=0.4                                 ← 黑 40% 投影
            feMerge(阴影 + 原图)
```

深填充 + 白描边 + 投影三层叠加 → 在黑画布、白图片、彩色节点上都清晰。形状是尾部内凹的斜箭头（Figma/Framer 那一类），非系统箭头。

其余表面的光标分工：

```
.react-flow__pane                       自定义 SVG 箭头
.react-flow__pane.draggable             grab
.react-flow__pane.dragging              grabbing
.react-flow__node.draggable             grab / .dragging → grabbing
.react-flow__handle.connectionindicator crosshair
.react-flow__edge.selectable            pointer
.react-flow__nodesselection-rect        grab
.react-flow__resize-control.*           ew / ns / nwse / nesw-resize
```

### 9.1 Neowow 的光标（哲学相反）

```html
<svg width="26" height="26" viewBox="0 0 32 32">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%"   stop-color="rgb(255,255,255)"/>
      <stop offset="100%" stop-color="rgb(215,215,215)"/>
    </linearGradient>
    <filter id="s"><feDropShadow dx="1" dy="1" stdDeviation="1"
                                 flood-color="rgba(0,0,0,0.3)"/></filter>
  </defs>
  <g filter="url(#s)">
    <path d="M 2 2 L 9 30 L 12 14 L 24 11 Z" fill="url(#g)"
          stroke="white" stroke-width="1.2" stroke-linejoin="round"/>
  </g>
</svg>
```
热点 `2 2`，fallback `auto`。

| | LibTV | Neowow |
| --- | --- | --- |
| 尺寸 / viewBox | 20×20 / `24.2461 24.2729`（非整数） | 26×26 / `32 32`（整数） |
| 作用域 | `.react-flow__pane`（仅画布空白区） | **`html` inline style（全站）** |
| 设置方式 | CSS 规则 | **JS 写 `documentElement.style.cursor`** |
| 填充 | `#181818` 深灰实心 | **linearGradient 白→#d7d7d7**（135°，macOS 风） |
| 描边 | `#ffffff` 1.3125px | `white` 1.2px + `stroke-linejoin="round"` |
| 阴影 | 手写 4 段 filter 链 | **`feDropShadow` 一行** |
| 路径 | 贝塞尔（尾部内凹） | 4 点直线多边形 |
| 热点 / fallback | `3 2` / `default` | `2 2` / `auto` |

LibTV 用**深色**光标（在浅色图片上更突出），只管画布 → 工具性。
Neowow 用**浅色渐变**，全站统一 → 品牌性。Neowow 实现更简洁（`feDropShadow` vs 手写滤镜链）。

---

## 10. 画布模式状态机 ★

模式 class 挂在 `.react-flow` 根元素上，用 CSS 后代选择器统一改光标和可交互性：

```css
.react-flow.capture-mode  .react-flow__node-image                     → pointer
.react-flow.focus-mode    .react-flow__node-video, …-video *          → not-allowed
.react-flow.hand-tool-mode .react-flow__pane                          → grab
.react-flow.hand-tool-mode .react-flow__pane:active                   → grabbing
.react-flow.mark-mode     .react-flow__node:not(…-image) .mark-mode-toggle → pointer
.react-flow.reference-pick-mode [data-ref-pickable="0"]               → not-allowed
.react-flow.reference-pick-mode .node-shell[data-ref-pickable="1"]    → pointer
.react-flow.reference-pick-mode .node-shell[data-ref-pickable="connected"] → default
.canvas-alt-copy-drag, .canvas-alt-copy-drag .react-flow__pane        → copy
```

| 模式 | 用途 |
| --- | --- |
| `capture-mode` | 取图模式，只有 image 节点可点 |
| `focus-mode` | 聚焦模式，video 节点整体禁用 |
| `hand-tool-mode` | 手型工具（底部 dock 的指针/抓手切换） |
| `mark-mode` | 标记模式，节点上出现 `.mark-mode-toggle` |
| `reference-pick-mode` | **引用拾取**，配 `data-ref-pickable="0\|1\|connected"` 三态 |
| `canvas-alt-copy-drag` | **Alt + 拖拽复制**，光标变 `copy` |

`reference-pick-mode` + `data-ref-pickable` 三态就是「@ 引用 / AutoLink」的交互实现：进入拾取模式后，画布上每个节点按能否被引用给出不同光标与状态。**这是纯 CSS 驱动的模式系统，零 JS 逐节点计算**，非常值得抄。

另从光标规则反推出的隐藏子系统（未逐一验证）：

```
.pictureEdit-module__*__markLayerPoint / markLayerBox     crosshair   图片标记图层
.pictureEdit-module__*__markLayerBrush / markLayerEraser  cell        画笔 / 橡皮
.pictureEdit-module__*__cardAddSubject                    pointer     「添加主体」
.angle-editor-* / .unified-scene.is-12-camera-mode                    角度编辑器 / 12 机位
.light-editor-* / .lcp-*                                              灯光 / 颜色编辑器
.clip-editor-scale-range / speed-range                                剪辑编辑器
.smp-upload-area / smp-preset-item                                    素材预设面板
```

---

## 11. 真实工程数据模型（《火了之后》- 副本，32 节点）

从 React Fiber 直读 `nodes` / `edges` props。

```
规模     32 节点 / 43 边
类型     image 11 · text 11 · video 10   （无 group —— 该工程未使用打组）
坐标     x: -360 → 4556,  y: 884 → 5047  （铺得很开）
渲染     节点虚拟化（DOM 仅 8 个），边不虚拟化（DOM 22 个）
```

### node.data 字段（生成 vs 上传，字段集不同）

```
生成节点  _lastAppliedFullyAtMs · _updatedAtMs · action · alt
          contentWidth / contentHeight · generatorType · name
          params                    ← 生成参数
          taskInfo                  ← 生成任务
          isStale / staleVersion    ← 陈旧标记 + 版本号（DAG 重算核心）
          portraitCertifiedInPlace  ← 人像合规认证（国内监管）
          protectionType · type · url

上传节点  _lastAppliedFullyAtMs · _updatedAtMs · action
          contentWidth / contentHeight · generatorType · name
          resourceMeta · uploaded   ← 上传专有
          protectionType · type · url
```

`_` 前缀 = 内部字段。`isStale` + `staleVersion` 是上游变更后标记下游产物过期的机制。

### edge 数据与渲染

```js
{ id:"e-0DWvdNMaLQ", source:"i-…", target:"i-…", type:"default",
  sourceHandle:"source", targetHandle:"target", data:{} }
```

- 全部 `type="default"`，`data` 为空 → **边纯拓扑，无业务数据**
- handle 名固定 `source`/`target` → **单进单出，不支持多端口**

```
g.react-flow__edge.react-flow__edge-default.nopan.selectable
└ path  stroke:#86909c (--canvas-edge)  stroke-width:2px
        stroke-dasharray:none      ← 实线（截图上像虚线是低 zoom 抗锯齿所致）
        fill:none  marker-end:null ← 无箭头，方向靠左→右布局表达
        d: 三次贝塞尔 M…C…
```

### 完成态节点 DOM（与空态不同）

```
.node-floating-ui                                    ← 框外标题，现在是两段
├── [11×11 图标] + span.text-[13px]  "image"
└── span.text-[11px].tabular-nums.opacity-80  "700 × 1000"
                    ↑ 等宽数字，多节点并排时数字不跳动

.group.overflow-visible                              ← 注意：完成态没有 rounded-xl
├── handle-left (0×0)
├── .absolute.inset-0.overflow-visible.rounded-xl    ← 外层，让选中环/handle 溢出
│   └── .absolute.overflow-hidden.rounded-xl  bg#171717  ← 内层裁切图片
│       └── .relative.h-full.w-full.transition-transform.duration-300
└── .pointer-events-none.absolute.left-0.top-0       ← 标记/热区叠加层
    └── .pointer-events-auto                          ← 局部恢复点击
```

双层 `rounded-xl` 嵌套：外 `overflow-visible` 让选中态溢出，内 `overflow-hidden` 裁切媒体。

### 背景点阵

```
React Flow <Background variant="dots">
<pattern width/height = 16.1976 (当前 zoom)  patternUnits="userSpaceOnUse">
  <circle fill="#474747" />        ← --canvas-bg-dot
容器 background: #141414           ← --canvas-bg
```

### 一条更正

`.react-flow` 的 class 为 `react-flow light`，但这是 **React Flow 12 `colorMode` 的默认值**，不代表画布处于浅色主题——实测所有 `--canvas-*` 仍为暗色（`--canvas-bg:#141414`，容器背景 `rgb(20,20,20)`）。`canvas-light:` variant 的真实触发条件未验证。

---

## 12. 节点浮层三件套 ★（选中态才完整出现）

`.node-floating-ui` 不是一个，而是**三个**，用 `origin-*` 区分动画锚点：

| 层 | 定位 class | 动画锚点 | 拖拽豁免 |
| --- | --- | --- | --- |
| ① 标题栏 | `absolute left-0` | `origin-bottom-left` | 无（可拖动节点） |
| ② 能力工具条 | `absolute left-1/2 -translate-x-1/2` | `origin-bottom` | `nodrag nowheel nopan` |
| ③ Composer | `absolute -bottom-4 left-1/2 -translate-x-1/2 translate-y-full z-20` | `origin-top` | `nodrag nowheel nopan` |

三者共用 `transition-[transform,opacity] duration-150 ease-out`。工具条和 Composer 都**可溢出节点宽度**（工具条 886px vs 节点 350px，左右各溢出 268px）。

### 12.1 工具条按「节点类型 × 产物状态」差异化

```
空态 video   floatingUI = 2   [标题 622×24] [Composer 660×192]         ← 无工具条
有内容 video floatingUI = 3   [标题 350×24] [工具条 886×42] [Composer 660×255]
有内容 text  floatingUI = 3   [标题 850×24] [工具条  42×42] [Composer 660×225]
```

工具条上的能力全是**对已有产物的后处理**，所以空态整条不渲染；text 没有媒体后处理能力，只剩一个通用图标按钮。

实测项（video，有内容）：

```
高清 | 片段重拍 | 逐帧拉片 | 智能去字幕 | 音视频分离 | 主体消除 | 截取首帧 | [图标×2]
```

image（**来源：用户截图，非本轮 DOM 实测**）：

```
人像质感调节[NEW]⌄ | 全景 | 多角度 | 打光 | 九宫格⌄ | HD高清⌄ | 元素编辑 | 图层分离 | 宫格切分⌄ | ✎ ⧉ ⤓ ⤢
```

### 12.2 工具条 DOM 规格（实测）

```
.node-floating-ui                      886×42  透明
└── .flex.w-max.items-center           886×42  透明      ← 两层透明包装
    └── .flex.items-center.justify-center.gap-1          ★ 胶囊容器
        bg #262626 · radius 12px · border-hair 0.8px #363636
        backdrop-blur(16px)                              ← 画布菜单是 32px
        shadow 0 4px 10px rgba(0,0,0,.25), 0 2px 4px rgba(0,0,0,.3)
        padding 4px · gap 4px
        ├── button 文字项 112×32
        │   text-[13px] px-3 py-2 h-8 rounded-lg gap-1 transition-colors
        │   text-canvas-controls-text
        │   hover:bg-canvas-controls-hover
        │   aria-expanded:bg-canvas-controls-hover        ← 下拉展开时保持高亮
        │   激活态 bg rgba(255,255,255,.1)
        │   └── badge 12×12
        │       bg-nt-icon-brand(#04caf6) rounded-full
        │       absolute -right-0.5 -top-0.5 size-3
        │       border-[3px] border-(--canvas-controls-bg)
        │       ← 用容器背景色做 3px 描边，在按钮边缘"挖"出干净缺口
        ├── div.mx-1.h-5                分隔线 1×20（4px 外边距）
        └── button 图标项 32×32         h-8 w-8 min-w-8 shrink-0 rounded-lg
```

### 12.3 Composer 填充态（660×255）

```
.bg-panel-background.rounded-2xl.border-hair.border-border-muted
shadow-[0px_4px_10px_0px_rgba(0,0,0,0.12)]      bg #262626 · radius 16px
└── .flex.min-h-0.flex-col.gap-2.p-2            658×253
    ├── 行1 能力 chip     642×30
    │   .flex.flex-wrap.items-center.gap-1.pl-1.pt-1
    │   参考/标记/特效/角色库/运镜 — 各 54×26（角色库 66×26）
    │   rounded-full px-2 py-1 bg rgba(255,255,255,.05)
    │   canvas-light:bg-[var(--color-black-alpha-5)]
    │
    ├── 行2 引用素材行   642×55                  ★
    │   .nopan.flex.w-full.min-w-0.flex-wrap.items-start.gap-2.pl-1
    │   └── 卡片 48×55  .cursor-grab.active:cursor-grabbing
    │       48×48 缩略图 + 编号角标(1/2) + @标记 + 视频时长(2.0s)
    │       可拖拽重排 —— 因为 prompt 里用「图片1」「图片2」引用，顺序有语义
    │
    ├── 行3 prompt 区    642×96
    │   .relative.flex-1.overflow-hidden.rounded-xl.p-2.min-h-20
    │   placeholder「描述你想要生成的画面内容，@引用素材」
    │
    └── 行4 参数行       642×32
        [437px] 模型版本 2.5 | 模式 全能参考 | 9:16 · 720P · 8s · 1个
        [201px] 积分消耗 + 发送
    + button.absolute.right-2.top-2.size-7.rounded-lg    收起按钮
```

### 12.4 LOD：低缩放隐藏浮层

zoom ≈ 0.23 时选中节点**只渲染标题栏**，工具条和 Composer 不出现；zoom = 1 时三层齐全。阈值未精确测定（介于 0.23 与 0.69 之间未验证）。这是大工程下的性能/可读性保护。

### 12.5 与 Neowow 的差异

| | LibTV | Neowow |
| --- | --- | --- |
| 空态工具条 | **无** | **有**（快捷提示词 + 模型选择器 + 词元计数） |
| 有内容工具条 | 产物后处理，全部平铺 | 产物后处理，**两级下拉收纳** |
| 模型选择器位置 | Composer 参数行 | **工具条内** |
| 浮层数量（有内容） | 3（标题 / 工具条 / Composer） | 2（工具条 / Composer，无独立标题层） |

详见 §14。

---

## 14. Neowow 有内容态实测（《王king》项目，53 节点）

```
规模   53 节点 / 94 边 / 0 group
类型   image 28 · video 22 · audio 3
变体   node-upload 21 · node-generation 25 · node-captureFrame 3
       node-markup 1 · node-angle 1 · node-cropped 1 · node-generated 1
```

变体比首轮空态测量丰富得多——`vfType(image/video/audio)` × `variant(upload/generation/captureFrame/markup/angle/cropped/generated)` 的二维组合。注意 `node-generation` 与 `node-generated` 并存（进行中 vs 已完成？未验证）。

### 14.1 edge（对比 LibTV）

```
Neowow  g.vue-flow__edge.vue-flow__edge-default.nopan
        ├── path.vue-flow__edge-interaction   stroke 透明 · width 12px   ← 点击热区
        └── path.vue-flow__edge-path          stroke rgba(255,255,255,.15) · width 2px
                                              dash none · marker-end url('#')（空引用）

LibTV   path only                             stroke #86909c 实色 · width 2px
                                              无 interaction 层
```

Neowow 连线更淡（白 15% vs 实色 `#86909c`），但给了 **12px 点击热区**——与 handle 68px hitbox 同一个 Fitts 定律取向。

### 14.2 上方工具条（`.toolbar-with-confirm`，525×38）

```
.vue-flow__node-toolbar  525×54  透明（z-1001）
└── .toolbar-with-confirm  525×38  透明        ← 容器也无背景，背景在按钮上
    ├── .hd-dropdown-wrapper「截帧」
    │   └── .media-toolbar-btn.tool-btn  h-28px · pad 2px 8px · radius 16px（全圆）
    │       color rgba(255,255,255,.7)
    │   └── .hd-dropdown-item  首帧 / 尾帧 / 自定义
    │       12px · pad 6px 12px · radius 4px · color rgba(255,255,255,.8)
    ├── .hd-dropdown-wrapper.hd-upscale-wrapper「高清\n5折」  ← 促销作为按钮第二行文本
    │   └── .hd-menu-heading「清晰度增强」10px · color rgba(255,255,255,.48)
    ├── .more-tools-dropdown「工具」
    │   └── .more-tools-item  radius 8px · pad 7px 10px · 12px
    │       LUT调色 / 提取音频 / 提取视频 / 人声分离 / 长度裁剪
    ├──「校验」
    └──「去字幕」
```

两处与 LibTV 的取向差异：

1. **两级收纳** —— 截帧›/高清›/工具›(5 项) 用下拉承接，工具条只 6 个入口；LibTV 把 9 项全平铺（886px 宽）。
2. **促销直接进按钮** —— 「高清」按钮第二行是「5折」文本，不是徽章。

### 14.3 Composer（`.bottom-toolbar-container`，746×428）

```
bg rgba(24,24,27,.98)        （= --panel-bg-rgba）
radius 20px                  （LibTV 16px）
border 0.8px rgba(255,255,255,.08)
backdrop-blur(10px)          （LibTV Composer 无 blur）
padding 12px · gap 6px
无 shadow                    （LibTV 有 0 4px 10px rgba(0,0,0,.12)）
```

**模式 tab（`.mode-tab-btn`）—— 横向平铺 6 个，非下拉**：

```
h 24.5px · pad 4px 10px · radius 12px · font 11px
默认  bg transparent            color rgba(255,255,255,.6)
激活  bg rgba(255,255,255,.15)  color rgba(255,255,255,.95)   class .is-active

全能参考(激活) | 视频编辑 | 视频延长 | 首尾帧 | 多图参考 | 动作模仿
```

LibTV 同一维度用的是下拉选择器（「全能参考 ⌄」）。Neowow 让模式一目了然，LibTV 省空间。

### 14.4 引用机制 —— 两家最大的产品差异 ★

```
LibTV    引用卡片行（Composer 行2）
         48×55 卡片 · 48×48 缩略图 + 编号角标 1/2 + @标记 + 时长
         cursor-grab 可拖拽重排
         prompt 正文里写「参考 🖼图片2 的整体艺术风格…🖼图片1（保持角色的头身比）」
         → 引用是编号，语义靠用户在正文里自己描述

Neowow   内联命名槽位（嵌在 prompt 文本流中）
         .mention-tag        radius 6px · bg rgba(111,111,111,.22) · font 13px
         └── .mention-tag-name  font 12px
         实际内容：
           @舞台参考[图片上传] 下着大雨，@首帧参考[图片上传] …
           @中年王king参考[图片上传] 的长相，身材，服饰，发型，@音色参考[音频上传] …
           @女孩参考[图片上传] 的长相…@音色参考[音频上传]
         → 每个槽位自带语义名 + 上传入口 + 媒体类型，引用与描述文字交织
```

Neowow 的命名槽位语义强得多：用户读 prompt 就知道每个引用扮演什么角色（舞台/首帧/角色长相/音色），而 LibTV 的「图片1/图片2」需要用户自己在正文里解释。

`.mention-tag` 是 prompt 富文本里的 inline chip，直接对应我们项目的 TipTap mention 体系。

### 14.5 浮层结构差异

```
LibTV   3 层  ① 标题栏(origin-bottom-left)  ② 工具条(origin-bottom)  ③ Composer(origin-top)
              三个都叫 .node-floating-ui，靠 origin-* 区分动画锚点

Neowow  2 层  ① 工具条  ② Composer
              两个都叫 .vue-flow__node-toolbar（Vue Flow 官方 NodeToolbar 组件），靠位置区分
              标题在节点内（.ai-node-external-title），不是独立浮层
```


---

## 13. 完整功能入口清单（从 aria-label 直读）

```
视图切换   工作流 · 故事板                          ← 顶栏两个 pill 的正式命名
顶栏       发布与分享 · 积分超市 · 打开 Agent
底部 dock  添加节点 · 移动 · 打开工具箱 · 素材库 · 角色库 · 历史记录 · 快捷键 · 教程
左下角     资产管理 · 整理画布(Alt+Shift+F) · 切换小地图 · 隐藏节点连线 · 网格吸附 · 缩放选项
缩放菜单   放大 ⌘+ · 缩小 ⌘- · 缩放至100%          （Mantine Menu）
Agent      历史对话 · Agent 设置 · CLI & Skill · 添加附件 · 选择模型 · Skill · 生成模式 · Send
协作       退出跟随
```

值得注意的三项：**整理画布 = auto-layout（带快捷键）**、**隐藏节点连线**（大工程连线太乱时的逃生阀）、**角色库**独立于素材库。



---

## 15. 添加节点子菜单真实 hover（08-31 补采）

截图：`competitor-evidence/libtv/2026-08-31/01–03`。

**`脚本›` 子菜单（2 项，纯文字 + 徽标，无图标）：**

| 项 | 徽标 | 对应注册表类型 |
| --- | --- | --- |
| 脚本 | NEW（青蓝底） | `script-v2` |
| 脚本（旧版） | Beta（灰底） | `script` |

两代脚本节点**在菜单里同时暴露**，印证 §2.1 的「script 与 script-v2 并存」技术债——他们选择让用户自己选代。

**`素材库›` 子菜单（2 项，纯文字）：** 风格库、特效库 → 对应 `material-style` / `material-lens`。底部 dock 的「素材库」按钮打开的是**左侧 assetboard 面板**（内容同样只有 风格库/特效库 两个入口，文案带「新增风格节点/特效节点 NEW」），与添加菜单子菜单同源。

子菜单形态：右侧展开、与父项垂直对齐、深灰圆角浮层、无分组标题无分隔线、项无 hover 高亮（高亮停在父项）。

## 16. 故事板视图（08-31 补采，双样本）

顶栏「工作流 | 故事板」切换（正式命名来自 aria-label）。截图：`04`（测试画布）/ `07`（真实工程）。

### 16.1 列生成规则（双样本互证）

**列 = 画布中出现的媒体类节点类型；工具类节点不建列。**

| 样本 | 画布节点 | 故事板列 |
| --- | --- | --- |
| 测试画布（7 节点） | 文本1、图片2、音频4、视频3、导演台6、智能剪辑5 | 音频、文本、图片、视频（**导演台/智能剪辑无列**） |
| 真实工程《火了之后》副本（32 节点 = text11/image11/video10） | text/image/video | 文本、图片、视频 |

列顺序固定为 音频 → 文本 → 图片 → 视频（按出现样本观察）。

### 16.2 条目 = 节点内资产，不是节点

真实工程里画布 DOM 只有 4 个可见节点（视口裁剪，`onlyRenderVisibleElements` 生效；ctrl+滚轮缩到 minZoom 0.1 后 32 个全进 DOM），但故事板三列共 24 个条目——每列枚举**节点内的每次生成/上传**，条目名 = 「节点名 - 副本」。元数据直接印在条目上：图片带 `Lib Image 1344x2016`，视频带 `2.5 · 8秒 · 720x1280`（模型分/时长/分辨率），上传件带原始文件名（`微信视频2026-08-07_...`）。

每条目两个动作：**添加到对话**（喂给右侧 Agent）与**查看该参考元素详情**。列头有「全部 ∨」筛选（视频列实测）与「放大」全屏入口。条目 sortable（键盘拖拽描述符合 dnd-kit 风格；未发现 react-beautiful-dnd 的 `data-rfd-*` 属性）。

### 16.3 文本节点内容解剖（真实工程直读）

文本节点内是**结构化分镜文档**而非自由文本：

```
标题行（如「8秒时尚大片视频提示词（参考图风格与角色，4分镜）」）
总风格段（一段式：画幅/场景/角色/运镜/光线/声音 全参数）
分镜N｜时码｜景别  ← h3 标题，如「分镜1｜0:00-1:6秒｜极端特写：杯子与手部」
  每镜一段完整运镜描述
负面提示词：不要…（逗号分隔的排除清单）
整体风格关键词：逗号分隔 tag 串
```

时码格式混用两种（`0:00-1:6` 与 `0.0s - 1.8s`），说明多份模板拼装。另有两种特殊文本节点：`步骤1`「根据风格图和提示词，生成角色场景图」、`步骤2`「脚本框架提示词+角色图+CVLM5.5模型 = 生成分镜头脚本」（h1 级标题）——**Agent 工作流配方的步骤留痕**，节点列表与故事板文本列都把它们当普通文本条目。

### 16.4 空态/占位

未生成资产的占位 = 深色块 + 语义线性图标 + 「待确认后生成」灰字（图片山形图标、视频播放键）。音频列无提示文字仅音符占位。占位块约 353×192（≈16:9）。

右侧 Agent 对话面板**跨视图常驻**。输入框 placeholder =「开始你的创作，或者 @ 引用工作流/节点/资源」——mention 体系覆盖工作流/节点/资源三类目标，与智影 A+B mention 方向互证。空态有 `/skill` 建议卡（皮克斯动画广告/爆款拉片复刻/新中式美学TVC/古典武侠电影全流程导演，带「换一批」）。

## 17. 资产管理 assetboard = 左侧 explorer（08-31 补采）

截图：`11-asset-manager-open.png`、`12-assetboard-assets-tab.png`。容器 class `assetboard-panel`，左侧全高停靠、可拖宽（竖向 resize separator）、底部「← 收起」。

**页签 1「画布」（画布元素清单）：**
- 头部：`画布元素` 标题 + `收起全部分组`（无组时 disabled）+ `筛选类型：全部 ∨`（类型筛选菜单）+ `搜索节点`
- 行 = 40px 圆角缩略图 + 节点名，**按类型分组排列**（步骤N → 视频节点4系 → 图片节点系 → 上传件 → 文本节点3系 → image）
- 每行两个动作：**定位到节点**（aria-label 直读；点击应触发画布聚焦）与**更多操作 ∨**
- 底栏计数「共 32 节点」

**页签 2「资产」：** `个人 | Agent` 分段切换（资产分个人资产与 Agent 产出两个域）+ 搜索框（`请输入搜索内容` + 筛选滑块图标）+ 文件夹树（当前仅 `待分类资产` 一个文件夹）。

## 18. 角色库 = 居中模态（08-31 补采）

截图：`10-left-panel-character.png`。非停靠面板，居中模态 ≈900×700。

- **精选区**：角色名（甜妹/清新少女）+ 标签排（女主·女·现代·青年·温柔）+ **四联预览**：全身图 / 面部特写 / **表情九宫格(3×3)** / 多视角呈现板（正背侧+头像组）+ 一句说明 + `+ 应用至画布` 白色主按钮
- 筛选行：`角色筛选 ∨` + `最近使用` 复选框
- 卡片区：**单行横滚**（左右圆形箭头），卡 = 半身图 + 名称；实测可见 甜妹/清新少女(选中态白描边)、霸总/精英大佬、温柔熟男/理想男友、清冷千金/白切黑女主、古风男主
- 无搜索框、无底部确认栏——唯一出口 × 与「应用至画布」

预设角色库带成套视觉资产（九宫格表情 + 多视角板）是**角色一致性**能力的展示位，与 §2.1 注册表的 `reference` 类型可能相关。

## 19. `canvas-light:` 触发条件与完整 token（08-31 补采）

**触发 = 应用级亮色主题。** 证据链：全站 81 条规则引用 `.canvas-light`；当前 `html` class 为 `dark`，**页面上没有任何元素携带 `.canvas-light`**（carriers=[]）；Tailwind 侧是自定义 variant（`canvas-light:bg-white` 编译为 `.canvas-light\:bg-white:is(.canvas-light *)`），即类挂到画布子树根、后代选择器全量生效。它是**画布子树scoped 的亮色主题**，不是独立功能开关。

`.canvas-light` 根规则完整 token（CSSOM 直读，未截断）：

```css
.canvas-light {
  --canvas-bg: #f5f5f5; --canvas-bg-dot: #dedede;
  --canvas-node-bg: #fff; --canvas-node-border: #e3e3e3; --canvas-node-border-selected: #919191;
  --canvas-handle: #919191; --canvas-handle-bg: transparent; --canvas-handle-icon: #000000b3;
  --canvas-edge: #c4c4c4; --canvas-edge-hover: #919191; --canvas-edge-selected: #525252;
  --canvas-controls-bg: #fff; --canvas-controls-border: #0000000f; --canvas-controls-text: #262626;
  --canvas-controls-text-muted: #919191; --canvas-controls-icon: #262626;
  --canvas-controls-hover: #0000000d; --canvas-controls-active: #00000014;
  --collab-presence-avatar-border: #fff;
  --canvas-minimap-bg: #ededede6; --canvas-minimap-mask: #0000000a; --canvas-minimap-node: #c4c4c4; --canvas-minimap-mask-stroke: #0003;
  --canvas-shadow-panel: 0 2px 5px #00000014;
  --canvas-shadow-dropdown: 0 4px 10px #0000001f, 0 2px 4px #0000000f;
  --canvas-shadow-menu: 0 8px 32px #00000014, 0 2px 8px #0000000a;
  --canvas-primary-btn-bg: #000000d9; --canvas-primary-btn-bg-hover: #000000b3; --canvas-primary-btn-icon: #fff;
  --canvas-selection-bg: #0000000f; --canvas-group-bg: #0000000d; --canvas-group-border: #00000014;
  --storyboard-group-shell-bg: #fff; --Stroke-Light: #e3e3e3; --Stroke-Medium: #c4c4c4;
  --seg-control-bg: #ebebeb; --seg-control-border: #e3e3e3; --seg-control-active-bg: var(--color-black-alpha-10); --seg-control-hover-bg: var(--color-black-alpha-5);
  --Surface-AgentPanel-background: #fff; --Surface-Canva-background: #f7f7f7; --Surface-Group-background: var(--canvas-bg);
  --assetboard-card-selected-bg: var(--color-neutral-50); --panel-background: var(--canvas-controls-bg);
  /* + 全套 fg/bg/border/btn/input/popover/card/switch/topnav 语义 token（neutral 阶映射） */
}
```

对智影的含义：亮色画布不是重写一套组件，是**一份 token 覆写 + Tailwind 自定义 variant**——暗色 token 表照抄此清单对称补齐即可获得双主题能力。

## 20. 2026-08-31 补采状态与待授权清单

**已采**：§15–§19（子菜单、故事板、assetboard、角色库、canvas-light）。截图 `competitor-evidence/libtv/2026-08-31/01–12`。

**交互采集（框选/吸附/打组）**：在测试画布（spaceId=6913007）进行——该画布遗留 7 个上轮测试节点（音频4/图片2/导演台6/文本1/视频3/智能剪辑5 + image），正好作解剖素材，测完统一删除恢复 0 节点。结果见后续追加。

**待用户授权项（触发即消耗竞品账号额度/产生真实内容）：**
1. 节点**生成中/失败**态——需在竞品画布跑一次真实生成（图或视频）并在进行中抓 DOM/截图；
2. Neowow 真实工程的生成态同上（§14 已采静态 53 节点结构）。

### 20.1 交互项结果（08-31 当日追加）

**吸附对齐（✓ 间接证据）**：触发「整理画布」auto-layout（真实点击）后，6 节点全部重排，坐标全部落在 12px 晶格上（mod 12 = [0,0]×6）：

```
重排后：y=192 行打包 x = 360 / 864 / 1632 / 2136 / 2904，第二行 y=696 x=360
节点间距 146–154px（350 宽与 622 宽节点混排，间距按 snap 网格取整）
```

与 §2.2 Fiber 的 `snapToGrid:true · snapGrid:[12,12]` 互证。注意布局前的既有坐标存在非 12 倍数（895、197）——**吸附作用于移动/布局，初始放置（菜单建点）不受网格约束**。

**整理画布交互细节（新采）**：auto-layout 执行后弹确认框「是否保留此次整理结果？」（还原 / 保留）——布局可撤销。快捷键 Alt+Shift+F（aria-label 直读）。

**框选/多选包络（✗ 输入通道受限）**：合成 PointerEvent 无法驱动 d3-drag（viewport 纹丝不动，三组事件形状均试）；MCP 真实 drag 被解释为点击（节点选中、位置不动）；节点选中后方向键无位移（无键盘 nudge）。选区矩形视觉规格只能从 token 侧记录：`--canvas-selection-bg: #0000000f`（亮色表，暗色对称）。**本项留待有真实鼠标通道的会话补采**。

**group 容器（✗ 同上）**：打组需要先多选成功，被框选通道卡住。已知侧写：注册表有 `group` 类型（§2.1）；亮色 token 有 `--canvas-group-bg: #0000000d`、`--canvas-group-border: #00000014`；assetboard 有「收起全部分组」按钮（无组时 disabled）。

**删除语义（✓ 实测）**：节点选中（click）+ Delete 即删，无确认弹窗；批量删除同样无确认。assetboard 行内「更多操作」菜单 = **重命名 / 复制**（无删除项）。

**清场自证**：6 个遗留测试节点全部删除，DOM 0 节点 / 0 边 / assetboard「共 0 节点」三源互证，终态截图 `14-canvas-restored-empty.jpeg`。

### 20.2 三个行为项的替代取证（源码读解，08-31 追加）

框选/打组/生成态三个行为项改从 `basketikun/infinite-canvas`（评审版 `ed013e8e`）源码直读完成，规格与可搬机制见 **`infinite-canvas-behavior-source-read-2026-08-31.md`**（自研画布，非 React Flow；注意与 LibTV 的实现来源不同）。§0 表中两个未覆盖行为项由此结清。
