---
target: 全部前端页面(web/app)
total_score: 27
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 4
timestamp: 2026-08-16T14-05-35Z
slug: web-app-all-pages
---
# 「知影」全站设计评审（A/B 双代理综合）
Method: dual-agent (A: critique-a · B: critique-b)
分数：门户30 认证29 工作台30 Admin29 Legal≈16，全站≈27/40 (Acceptable偏上)
P0: 密码找回未接入无人工通道（账号资产永久丢失风险）
P1: /canvas SSR水合不匹配(leftOpen) | 工具栏12图标零tooltip+无名按钮 | Legal亮色孤岛 | Admin枚举未本地化
P2: Agent错误裸英文不可行动 | Toggle Sidebar英文 | Admin导航15项无分组+度量格式 | SSE截断 | 移动端登录入口/圆角双轨/空态文案双轨/emoji图标
P3: Pretendard简中子集存疑 | 页脚无备案主体
亮点: 画布空态全站标杆 | Agent Trace范本 | 认证表单可访问性最佳 | anti-slop全项通过 | 检测器仅3命中且均判误报/偏严
