# 知影 · 产品方向契约（PRODUCT）

> 本文件是前端视觉/交互方向的唯一权威契约。界面语法若有冲突，以本文件为准；
> 发现本文件与已验证的真实产品行为矛盾时，修改本文件而不是迁就文档。

## 定位

知影是中立 AI 影视 / 短剧 / 漫剧创作工作台：资产驱动生成，不自研生成模型。
形态对齐 ChatCut（对话式创作与剪辑）+ LibTV/TapNow（无限画布优先）。

## 布局语法（LibTV 全量）

**画布是产品本体。** 工作流画布铺满全部视口，所有面板与工具都是按需出现的浮层，永不切分画布。

| 区域 | 语法 |
| --- | --- |
| 画布 | `inset-0` 全幅，是唯一参与布局的层 |
| 左缘窄轨 | 唯一常驻 chrome：~42px 浮动竖轨（`left-3 top-1/2`），承载面板 tab、画布工具、Agent 开关、教程；`<lg` 隐藏（Sheet 兜底） |
| 左面板（画布/资产/世界书） | 按需浮层 `absolute left-16 top-14 bottom-4`，覆盖画布不挤压；再点同 tab 收起；外缘可拖宽 |
| Agent 坞 | 右缘浮层 `absolute right-3 top-14 bottom-4`，全视图统一；`--agent-overlay-w` CSS 变量供剪辑工具行等避让 |
| 底部命令条 | 居中 `bottom-5`，`w-[min(560px,100%-6rem)]`：+ 开节点菜单 / 输入派发 Agent / 有选中出删除钮。是产品签名元素 |
| 顶栏 | 极细浮岛（≤48px，pointer-events-none 底座）：品牌+标题+保存态+视图 tab+世界书；右侧 presence/评论/成员/账户；分享等入「画布菜单」 |
| 左下 | 缩放丸 + 「视图选项」popover（整理/小地图/连线/吸附/外观）——收编为两枚控件，避免与命令条碰撞 |
| 右下 | minimap（空态不渲染） |
| 移动 `<lg` | 窄轨隐藏；左面板/Agent 走 Sheet；命令条保留 |

## 视图语法

- **工作流**：上述完整语法。
- **故事板**：画布区换为故事板卡列表，chrome 相同。
- **剪辑（ChatCut 剪辑台）**：Viewer 主导（flex-1）+ 时间线贴底 + 顶部工具行；检查器是按需浮层（选中片段自动出现，或工具条「详情面板」钮开合），不占布局宽。
- **世界书**：编辑器主区 + 左缘窄轨只剩世界书/Agent 入口。

## 视觉世界

- 冷石墨阶梯 surface（`bg-surface-*` 阶梯 token）+ 青 `#22c8f0` 强调色。
- 浮层 = 玻璃卡：`bg-surface-panel/95`（工具类 `bg-surface-toolbar/90`）+ `backdrop-blur-xl` + `shadow-pop` + `border-line-soft` + `rounded-2xl`（浮层）/ `rounded-[12px]`（控件条）。
- 深色/浅色双主题经「视图选项」popover 切换；网格样式（点阵/网格线/空白）同处。
- 禁用：AI 紫渐变、泛用玻璃拟态堆叠、装饰性 mesh 背景。

## 交互契约

- 命令条提交 = 真派发 `handleAgentSubmit` 并展开 Agent 浮层（窄屏开 Sheet）。
- 节点指令提交走 `setAgentPrefill`（不另造输入实现）。
- 面板开合语义：窄轨 tab 再点 = 收起；浮层底部有收起键。
- 错误呈现：友好摘要 + 可展开技术详情，不把后端异常链直接给用户。
- 空态不放大型假控件；minimap 空态不渲染；按钮无实链时禁用并给原因。

## 验证基线

- `npm run lint --prefix web`（ESLint + 规模检查）、`npm run build --prefix web` 必须绿。
- 语法验收脚本：`harness/tasks/*/artifacts/ui-acceptance/grammar-acceptance.py`（9 项结构断言 + 截图）。
- 变更后跑一次 impeccable detect；字号等非阻断 advisory 跟随代码库既有 ramp。
