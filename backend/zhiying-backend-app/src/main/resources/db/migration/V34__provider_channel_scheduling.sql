-- V34: 多渠道调度 + 供应商调用日志
-- 1) 同一模型可路由到多个渠道（ai_model_route 已支持多行，findRoute 改为 findRoutes 取全部）
-- 2) 渠道权重（load balance）：同优先级内按权重轮询
-- 3) 每次调用记录选取了哪个渠道、结果如何

-- 路由表增加权重（默认 1，同优先级内按权重轮询）
alter table ai_model_route
    add column if not exists weight integer not null default 1;

-- 渠道唯一名（渠道即 provider_instance 行，id 已唯一；channel_name 作为人类可读别名，非 PK）
alter table ai_provider_instance
    add column if not exists channel_name varchar(128);

comment on column ai_provider_instance.channel_name is '渠道名（唯一）：如 happy-image-1, happy-image-2, grok-main';

-- 渠道名唯一索引（允许 NULL，建渠道时必填）
create unique index if not exists uk_provider_channel_name
    on ai_provider_instance (channel_name)
    where channel_name is not null;

-- 供应商调用日志
create table if not exists provider_call_log (
    id              bigserial primary key,
    created_at      timestamptz not null default now(),
    model_id        varchar(128) not null,
    modality        varchar(32) not null,
    operation       varchar(64) not null,
    provider_instance_id varchar(64) not null,
    channel_name    varchar(128),
    credential_id   varchar(64),
    status          varchar(32) not null,
    error_code      varchar(128),
    error_message   text,
    duration_ms     integer,
    request_id      varchar(128),
    metadata_json   jsonb
);

comment on table provider_call_log is '供应商调用日志：每次模型调用记录选取的渠道、结果、耗时';
comment on column provider_call_log.status is 'success | failure | timeout';
comment on column provider_call_log.channel_name is '选取的渠道名（ai_provider_instance.channel_name）';

create index if not exists idx_pcl_model_created
    on provider_call_log (model_id, created_at desc);
create index if not exists idx_pcl_provider_created
    on provider_call_log (provider_instance_id, created_at desc);
create index if not exists idx_pcl_status_created
    on provider_call_log (status, created_at desc);

-- 存量渠道补 channel_name = id（保证有值）
update ai_provider_instance
   set channel_name = id
 where channel_name is null;
