-- Y3-PR3 / G6：项目级跨会话记忆 + memory_search（设计 §4.3，裁决 #1/#2/#14/#15）
--
-- 检索走 pg_trgm：官方 postgres 镜像自带 contrib，`create extension` 零换镜像；
-- 不建向量列（§4.3 二期只加 embedding 列与 HNSW 索引，不改本表语义）。
create extension if not exists pg_trgm;

-- 项目级开关（裁决 #15）：关闭后不抽取、不检索，已有记忆保留。
-- 落 studio_project 而不是 studio_project_workspace：workspace 行只在画布首次保存时插入
-- （ProjectWorkspaceCaseImpl.save → workspaces.insert），没有画布的项目上 update 会静默写 0 行；
-- studio_project 每个项目恒有一行（V4），开关不会丢。
alter table studio_project
    add column agent_memory_enabled boolean not null default true;

create table agent_project_memory (
    id varchar(40) primary key,
    -- 外键按现有迁移核对：studio_project.id / identity_user.id / agent_session.id 都是 varchar(40)
    project_id varchar(40) not null references studio_project(id) on delete cascade,
    workspace_id varchar(64) not null,
    user_id varchar(40) not null references identity_user(id) on delete cascade,
    kind varchar(24) not null,
    text text not null,
    confidence numeric(3, 2) not null default 0.60,
    source_run_id varchar(40),
    -- 会话被清理时记忆保留（来源只做展示），不随会话删除。
    source_session_id varchar(40) references agent_session(id) on delete set null,
    -- 去重键：只用于 (project_id, text_hash) 唯一索引，不参与任何安全判断（§4.2）。
    text_hash varchar(64) not null,
    deleted_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint agent_project_memory_kind_check
        check (kind in ('character', 'scene', 'style', 'decision', 'preference', 'fact')),
    constraint agent_project_memory_confidence_check check (confidence >= 0 and confidence <= 1)
);

-- 幂等：同一项目内相同文本只留一条；软删后允许重新沉淀。
create unique index agent_project_memory_dedup_idx
    on agent_project_memory (project_id, text_hash)
    where deleted_at is null;

create index agent_project_memory_trgm_idx
    on agent_project_memory using gin (text gin_trgm_ops);

create index agent_project_memory_project_idx
    on agent_project_memory (project_id, created_at desc)
    where deleted_at is null;

-- 30 天物理清理按 deleted_at 扫软删行。
create index agent_project_memory_purge_idx
    on agent_project_memory (deleted_at)
    where deleted_at is not null;
