# liblib.tv 行为清单（交互模型）

> 来源：登录后实勘 https://www.liblib.tv/ 首页与 `/canvas` 创作态（2026-08-12）。
> 记录**交互模型与机制**（功能性分析），供知影对齐参考。知影实现用自己的内容/资产。
> 配套：`DESIGN_TOKENS.md`（测量值）、`PAGE_TOPOLOGY.md`（结构）、`components/canvas-node-system.spec.md`（画布）。

## 全站基线（实测）

- 非 Next.js SPA（无 `__next` / `__NEXT_DATA__`）
- **无平滑滚动库**（无 Lenis / Locomotive）——原生滚动
- 画布编辑器 = **React Flow**
- 设计 token 命名空间 `nt-`（如 `nt-bg-body`、`nt-border-neutral-l1`）

## 首页行为

| 区段 | 交互模型 | 机制 |
| --- | --- | --- |
| 顶部活动条 | **time-driven** + click | 倒计时每秒刷新（「活动剩余 X天X时X分X秒」）；关闭后本会话隐藏 |
| 侧栏 | click | 折叠/展开（折叠为窄图标轨 68px；展开显示文字，实测 240px） |
| Hero 能力轮播 | **time-driven autoplay** + click | 5 slide 自动轮播；prev/next 箭头 + 5 圆点手动切换。实测无需 hover 即自转 |
| 新人红包浮层 | 首访触发 + click | 注册 CTA + 关闭 |
| Agent 输入框 | click / 输入态 | 空内容时「发送」disabled；「添加附件」为 menu |
| Skills 卡片网格 | click（+ 横向滚动） | 分类横向滚动；「使用 Skill」未登录 → **登录墙**；「详情」→ Skill 详情 |
| 精选画布画廊 | click | 类别 pill 筛选 + 搜索；「查看创作过程」→ 打开**只读画布 modal**（部分卡片 disabled） |

**登录墙**：「新建画布创作」「使用 Skill」未登录均弹登录（微信扫码 / 手机号 / QQ）。

## 只读画布 modal（公开，无需登录）

- 横幅「只读模式，如需创建请点击」+「复制项目」
- React Flow 画布：`react-flow__node-group`（故事幕，可嵌套 parent）+ `react-flow__node-video-story`（800×400 分镜表卡片）
- 交互：平移 / 缩放（只读，不可编辑）；底部有「点击可显示/隐藏画布上的连线」提示 + 缩放百分比

## 创作态画布行为（登录后）

### 顶栏
项目名 inline 编辑 · 画布页签（多画布 dialog）· **模式切换【工作流 ｜ 故事板】** · 发布与分享 dialog · 积分/会员 · 打开 Agent

### 左侧工具栏（竖排）
添加节点 · 移动 · 工具箱 · 素材库 · **角色库** · 历史记录 · 快捷键 · 教程

### 画布
- **双击空白** → 自由生成节点
- 空画布中央快捷入口：故事脚本生成 / 角色三视图 / 全能参考生视频 SD2.5 / 音频生视频 SD2.5
- 点状网格背景（`react-flow__background`）
- 节点拖拽移动、ctrl/meta+wheel 围绕光标缩放、空白拖拽平移
- 选中态：`outline: 2.4px solid #F7F7F7`（知影用按类型的彩色 ring，语义更强，**有意保留差异**）

### 节点卡片（图片节点实测 622×350）
```
.react-flow__node-image
└─ .node-shell
   ├─ .node-floating-ui   (24px 浮动工具栏, transition-[transform,opacity] duration-150 ease-out)
   └─ .group.rounded-xl   (bg #262626, radius 12px)
      ├─ 标题「图片节点 1」
      ├─ 尝试操作：图生图 / 图片高清 / 参考 / 标记 / 风格
      └─ 底栏：模型「Lib Image」·「16:9 · 标准画质 · 2K · 1张」· 积分「18」
```
端口：左 target / 右 source（`react-flow__handle-left/right`）

### 底部工具栏
资产管理 · 整理画布（**Alt+Shift+F** 自动布局）· 切换小地图 · 隐藏节点连线 · 网格吸附 · 缩放选项

### 故事板模式
- 顶栏 toggle 切换
- 同一批节点按**类型分横向泳道**（文本 / 图片 / 视频 …），每道有标题 + 内容卡 + 「放大图片 / 放大视频」
- 本质：工作流图数据的另一种（泳道/时间线）视图 —— **纯视图投影，不改数据**

## 未采集（受限/未展开）

- hover 态的精确 transition 参数（duration/easing）——未逐元素测量
- 响应式断点精确值（仅确认桌面优先：`b992:min-w-[1200px]`，`b768:` 断点存在）
- 多节点连线后各 edgeKind 的颜色/线型差异（未连满测试）
- 导演台节点内部、智能剪辑/逐帧拉片节点的参数面板细节

## 知影对齐状态（2026-08-12）

已对齐：Pretendard 字体 · 暗色 token · 节点卡片结构（本就是 LibTV §11 复刻）· 边语义分色（知影更强）· 智能剪辑/逐帧拉片节点 · **故事板泳道视图** · **角色库面板** · 首页能力轮播

有意保留差异：**品牌色用知影薄荷绿 `#a8e6c1`**（不照搬 liblib 青 `#09CAF5`）；选中态用按类型彩色 ring（不用纯白 outline）。

架构差异（已决策不追随）：liblib 把角色/场景做成资产库而非节点 —— 知影后端 `library_asset` 已就绪且 G0 契约禁止再拆，前端接通推迟 M2/M3。详见 `asset-library-backend-readiness.md`。
