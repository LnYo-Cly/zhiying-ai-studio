# 首页首屏与移动端设计调整

Task Contract: harness-task/v1
Task Package Index: required

## 目标

修正知影首页首屏，避免移动端承载桌面端过多元素；桌面端保持创作入口完整，移动端转为极简主视觉入口。

## 范围

- 做什么：调整 `web/app/page.tsx` 的首页布局和响应式显示。
- 不做什么：不接接口、不引入新组件库、不做完整工作台、不保存临时截图到仓库。
- 主要风险：无真实视频/图片素材时，移动端只能用渐变主视觉，后续如需更强影像感应补真实素材。

## 预算选择

选择预算：simple

选择理由：单页面静态视觉调整，只有一个源码文件是主要变更点。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | external | URL:https://xyq.jianying.com/ | 桌面 prompt 入口参考 | coordinator |
| C-002 | external | URL:https://framia.pro/ | 留白、轻量标签参考 | coordinator |
| C-003 | external | URL:https://jimeng.jianying.com/ | 移动端单 CTA 主视觉参考 | coordinator |
| C-004 | code | TARGET:web/app/page.tsx | 首页实现位置 | coordinator |

## 步骤

1. 对比参考站桌面/移动端首屏。
2. 将移动端简化为主视觉 + CTA，隐藏 prompt 工具和推荐卡。
3. 保持桌面端 prompt 入口和推荐卡。
4. 构建并截图验证。

## 验收标准

- [x] 移动端不再显示工具 chips、示例 prompt、推荐卡。
- [x] 移动端只有一个主 CTA。
- [x] 桌面端保留 prompt 输入体验。
- [x] `npm run build --prefix web` 通过。

## 工作树（Worktree）

- 路径：当前工作树
- 分支：当前分支
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：simple 单页面调整，开 worktree 成本高于收益。

## 长程任务判定

- 是否属于长程任务：否
- 合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：需要新素材、品牌规范或真实交互时停下确认。

## 审查判定

- 是否需要对抗性审查：否
- 报告文件：不适用
- Reviewer：self
- No-finding 要求：不适用

## 关联

- 相关 Regression Gate：web build
- 审查报告：不适用
- Generated Ledger：`coding-agent-harness/governance/generated/Harness-Ledger.md`
- 前置任务：无
