-- V49: 项目分享链接（P2 收尾）：owner 生成 token → 持链者登录后兑换为 viewer 成员。
-- 语义 = 自动化成员邀请（复用成员体系全部权限/WS/可见性逻辑，零新权限概念）。
-- 关闭分享 = token 作废；已兑换成员保留，owner 可按成员管理移除。
alter table studio_project add column if not exists share_token varchar(64);
alter table studio_project add column if not exists share_enabled boolean not null default false;

create index if not exists idx_project_share_token
    on studio_project (share_token) where share_enabled;
