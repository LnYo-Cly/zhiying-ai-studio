-- V44: 画布协作 op 日志（P1 实时画布）。
-- append-only：每行一个 op 一个 seq；断线重连按 seq 区间补发，超阈值回 snapshot。
-- 快照基线：studio_project_workspace.last_applied_seq（flush 时与文档原子同行更新）。
create table if not exists workspace_op_log (
    id bigint primary key generated always as identity,
    workspace_id varchar(40) not null,
    seq bigint not null,
    actor_id varchar(40) not null,
    op jsonb not null,
    created_at timestamptz not null default now(),
    unique (workspace_id, seq)
);

create index if not exists idx_workspace_op_log_tail
    on workspace_op_log (workspace_id, seq desc);

alter table studio_project_workspace
    add column if not exists last_applied_seq bigint not null default 0;
