# 知影 M1 画布设计稿

> 目标：把小云雀的引导式入口 + Liblib 的专业节点画布，收敛成知影自己的 M1 画布与首页。
> 结论：UI 继续自绘（React/Tailwind），执行层再接 JSON workflow / FlowGram runtime / ai4j executor。

## 1. 设计目标

- 首页要轻：像小云雀，先让人知道“能创作什么”。
- 画布要专业：像 Liblib，能看见节点、连线、参数、候选结果。
- M1 只做一条最小可用链路：角色卡 + 场景卡 + 分镜 + 视频候选 + 快选结果。
- 不做大而全工作台，不做完整时间线剪辑器，不做 FlowGram UI 壳。

## 2. 竞品观察

### 小云雀

- 首页是大标题 + 输入框 + 功能卡。
- 画布初态很轻，常见只有一个主节点。
- 节点菜单偏向引导式：角色 / 场景 / 文本 / 图片 / 视频 / 音频 / 3D导演台。
- 角色和场景准备好后，会进入分镜脚本生成，再收口到分集视频页。
- 样式偏浅色、圆角、留白多。

### Liblib

- 画布是深色点阵网格，典型 graph editor。
- 节点有明确的选中态、动作条、连接点、上下文参数面板。
- 节点支持多输入，汇聚节点很常见。
- 节点动作更细：图生图、图片高清、首尾帧生成视频、首帧生成视频、文生视频等。
- 样式偏专业、密度高、技术感强。

## 3. 知影的信息架构

### 首页

- 轻入口
- 解释能力
- 一个主 CTA：进入画布 / 立即生成

### 画布

- 主要工作面
- 节点图 + 右侧 Inspector
- 资产引用、首尾帧、候选结果、快选动作都在这里完成

### 分集页

- 作为结果收口页存在
- 只承接“生成完成后的分集列表 / 批量 / 编辑”

## 4. 节点目录（M1）

### 4.1 角色节点

- 内容：三视图、表情、服装、音色指针
- 作用：角色一致性锚点
- 动作：上传、换装、锁定、打开参考
- 连线：可输出到多个分镜 / 视频候选

### 4.2 场景节点

- 内容：背景图、光线、氛围、空间规则
- 作用：场景一致性锚点
- 动作：换背景、调光、锁定
- 连线：可输出到多个分镜 / 视频候选

### 4.3 分镜节点

- 内容：prompt、时长、模型偏好、上一镜尾帧
- 作用：最小创作单位
- 动作：编辑、复制、上移、下移、生成候选
- 连线：接角色、场景、图片参考、上一镜尾帧

### 4.4 图片参考节点

- 内容：风格图、首帧草图、三视图、局部参考
- 作用：视觉参考层
- 动作：图生图、高清、设为参考
- 连线：可喂给分镜 / 视频候选

### 4.5 视频候选节点

- 内容：Seedance / Kling 候选、分数、尾帧
- 作用：承接生成结果与快选
- 动作：采用、重抽、对比尾帧
- 连线：回写到下一镜首帧或脚本汇聚

### 4.6 脚本汇聚节点

- 内容：多输入汇总
- 作用：把分散资产收口成脚本上下文
- 动作：生成脚本、回写分镜
- 连线：允许多入

### 4.7 Start / End

- 存在于 schema
- 默认不显示在 UI
- 需要时只作为隐式 workflow 锚点

## 5. 连线规则

- 默认：左进右出
- 每节点只保留 1 个左口 + 1 个右口，先别复杂化
- 多连线允许
- 脚本汇聚节点允许多入
- 角色 / 场景可同时喂多个分镜
- 边类型先定 4 种：
  - `reference`
  - `continuity`
  - `compose`
  - `result`

## 6. 点击与状态

### 节点点击

- 选中节点
- 打开右侧 / 下方 Inspector
- 显示该类型的动作 chip

### 空白点击

- 取消选中

### 边点击

- 选中边
- 支持删除 / 重连

### `+` 点击

- 打开添加节点菜单

### 节点状态

- `default`
- `hover`
- `selected`
- `generating`
- `success`
- `error`

## 7. 画布工具

- 网格吸附
- 小地图
- 整理画布
- 显隐边
- 缩放
- 资产管理

## 8. 移动端策略

- 不做完整自由画布
- 改成：列表 + 底部抽屉 + 全屏节点编辑
- 首页继续保留轻入口

## 9. UI / 执行层分工

### UI

- React / Tailwind 自绘
- 节点、连线、参数面板、候选卡都由前端控制

### 执行

- workflow JSON 是中间层
- 后端可接 FlowGram runtime 或 ai4j executor
- 不把 FlowGram 直接当 UI 壳

## 10. 实现顺序

1. 定义 workflow / node / edge schema
2. 做画布壳与节点选中态
3. 做 add-node 菜单
4. 做 Inspector
5. 做连线与多入汇聚
6. 接入本地 mock 预览与快选

## 11. 本地参考

- `G:\My_Project\python\gitlab\产品\zhiying\.codex-artifacts\xyq-canvas-page1.png`
- `G:\My_Project\python\gitlab\产品\zhiying\.codex-artifacts\xyq-video-page.png`
- `G:\My_Project\python\gitlab\产品\zhiying\.codex-artifacts\liblib-current-graph-5nodes.png`
- `G:\My_Project\python\gitlab\产品\zhiying\.codex-artifacts\liblib-role-selected.png`
- `G:\My_Project\python\gitlab\产品\zhiying\.codex-artifacts\liblib-video-selected.png`

