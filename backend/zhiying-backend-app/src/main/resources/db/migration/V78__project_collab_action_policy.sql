-- C3：项目级高成本动作角色策略
--
-- 协作角色仍只有 owner > editor > viewer 三档；owner 恒可批准 Agent 操作与触发视频生成，
-- viewer 沿用只读语义。这里只给项目加两个布尔开关，决定 editor 能否做这两类高成本动作：
-- 批准 Agent 批量改动/生成提案、触发单价最高的视频生成（含 MCP generation.queue）。
-- 存量项目默认 true（零迁移破坏：升级前后 editor 行为不变），owner 在画布成员菜单里收紧。
alter table studio_project
    add column if not exists editor_can_approve_agent boolean not null default true,
    add column if not exists editor_can_generate_video boolean not null default true;
