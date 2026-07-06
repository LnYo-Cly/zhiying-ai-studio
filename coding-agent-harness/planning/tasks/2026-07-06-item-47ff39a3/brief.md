# 对齐小云雀画布细节 - Brief

## 目标

把 `/create` 从深色厚重节点画布，压回小云雀生产页的浅灰无限画布、小节点、浮动胶囊、底部 prompt 参数抽屉；保留现有 workflow JSON、端口连线、双击菜单能力。

## 参考证据

- Chrome 登录态历史定位到小云雀：`https://xyq.jianying.com/novel/detail/canvas?...`
- 实测小云雀：浅灰画布、多列小节点、极细曲线、选中视频节点后底部/中部白色 prompt 抽屉、紫色虚线高亮相关连线、左侧 folder/help 浮条、顶部/底部悬浮胶囊。
- Liblib 当前 `开始创作` 触发登录弹窗；本轮只使用仓库既有 liblib 画布截图作为辅助，不阻塞 `/create` 向小云雀主样式靠齐。

## 非目标

- 不接真实 `/v1/videos`。
- 不改后端。
- 不重写首页和 `/studio`。
