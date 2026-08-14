# liblib.tv 设计 token（测量事实，供参考）

> 来源：`getComputedStyle()` 实测于 https://www.liblib.tv/ 首页与「查看创作过程」只读画布弹窗。
> 这些是 liblib 的视觉测量值，作为知影对齐的**参考基准**；知影最终用自己的 token（见 `web/app/globals.css`），按需映射。

## 配色（暗色主题）

| 用途 | 值 | 备注 |
| --- | --- | --- |
| 页面底色 | `#141414` (rgb 20,20,20) | body bg |
| 略带绿的黑 | `#171B17` (rgb 23,27,23) | 部分卡片/分区底 |
| 次级面板黑 | `#161616` / `#1C1C1C` | 画布只读容器 dark |
| 画布只读容器（亮） | `#F5F5F5` | `b768:` 断点 |
| 主文字 | `#F7F7F7` | h2/body fg |
| 纯白 | `#FFFFFF` | h3/强调 |
| 次级文字 | `rgba(255,255,255,0.6)` | 辅助说明 |
| 中性灰 | `#919191` / `#525252` | 标签/占位 |
| 强调青（主色） | `#04CAF6` / `#09CAF5` (rgb 4/9,202,246) | CTA/选中/链接高亮 |
| 浅粉徽标底 | `#FFEFF7` | 标签底色之一 |
| 橙色强调 | `#F2A93A` (rgb 242,169,58) | 角标/活动色 |
| 按钮底（半透暗） | `rgba(38,38,38,0.8)` | 默认次级按钮 |
| 半透白底 | `rgba(255,255,255,0.08)` | hover/分隔 |

## 字体

- 显示/正文：**Pretendard**（韩系无衬线），`-apple-system` 回退
- h2：`20px / 600 / line-height 28px / #F7F7F7`
- h3：`14px / 500 / #FFFFFF`
- 按钮：`13px / 400`

## 尺寸/圆角

- 按钮圆角：`8px`；按钮高度：`32px`；按钮内边距：`0 10px`
- 画布节点卡片 `node-shell`：`rounded-xl`（12px），`flex flex-col`，`overflow-hidden`
- 左侧节点工具栏 aside：宽 `68px`（创作态）

## 技术标志（实测）

- 站点框架：**非 Next.js**（SPA），无 `__next`、无 `__NEXT_DATA__`
- 平滑滚动库：**无 Lenis / 无 Locomotive**
- **画布编辑器：React Flow**（`react-flow__node` / `react-flow__node-group` / `react-flow__node-video-story`）
- 设计 token 命名空间：`nt-`（如 `nt-bg-body`、`nt-border-neutral-l1`）

## 待补（登录后 / 行为扫荡后）

- hero 轮播切换动效（fade/slide、duration、autoplay 间隔）
- 卡片 hover 态（scale/shadow/border 变化与 transition）
- 顶栏滚动吸顶/收起行为
- 响应式断点（侧栏折叠点、画廊列数变化）
- 创作态画布：节点工具栏分类、端口连线交互、参数面板、运行态
