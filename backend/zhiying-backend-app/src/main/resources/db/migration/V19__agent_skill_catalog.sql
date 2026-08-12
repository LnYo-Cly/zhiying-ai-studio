-- Database is the Skill source of truth. Runtime never scans .agents/skills or .ai4j/skills.
create table agent_skill (
    id varchar(64) primary key,
    runtime_name varchar(128) not null,
    display_name varchar(160) not null,
    description varchar(1000) not null default '',
    icon_asset_id varchar(128),
    category varchar(64) not null default '通用',
    price_credits int not null default 0,
    enabled boolean not null default true,
    disable_model_invocation boolean not null default false,
    sort_order int not null default 0,
    content text not null,
    version int not null default 1,
    deleted_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint agent_skill_runtime_name_check check (runtime_name ~ '^[a-z0-9][a-z0-9._-]{0,127}$'),
    constraint agent_skill_price_check check (price_credits >= 0),
    constraint agent_skill_sort_order_check check (sort_order >= 0),
    constraint agent_skill_content_size_check check (octet_length(content) <= 48000 and char_length(content) <= 12000)
);

create index agent_skill_enabled_order_idx
    on agent_skill (enabled, sort_order, id);

create unique index agent_skill_runtime_name_uidx
    on agent_skill (runtime_name)
    where deleted_at is null;
