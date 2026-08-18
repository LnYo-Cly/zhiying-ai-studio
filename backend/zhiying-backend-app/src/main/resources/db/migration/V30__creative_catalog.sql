-- creative-catalog-v1: 特效 / 运镜 / 风格市场
create table if not exists creative_catalog_item (
    id varchar(64) primary key,
    kind varchar(32) not null,
    name varchar(160) not null,
    preview_uri varchar(512),
    prompt_payload jsonb not null default '{}'::jsonb,
    author_id varchar(64) not null default 'official',
    author_name varchar(120) not null default '知影官方',
    commercial boolean not null default true,
    tags jsonb not null default '[]'::jsonb,
    sort_rank int not null default 0,
    usage_count bigint not null default 0,
    status varchar(16) not null default 'active',
    model_constraints jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint creative_catalog_item_kind_check check (kind in ('effect', 'camera_move', 'style_preset')),
    constraint creative_catalog_item_status_check check (status in ('active', 'hidden')),
    constraint creative_catalog_item_sort_check check (sort_rank >= 0),
    constraint creative_catalog_item_usage_check check (usage_count >= 0)
);

create index if not exists creative_catalog_item_kind_status_idx
    on creative_catalog_item (kind, status, sort_rank, id);

create table if not exists creative_catalog_favorite (
    user_id varchar(64) not null,
    item_id varchar(64) not null references creative_catalog_item (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, item_id)
);

create index if not exists creative_catalog_favorite_item_idx
    on creative_catalog_favorite (item_id);

create table if not exists creative_catalog_usage (
    id varchar(64) primary key,
    user_id varchar(64) not null,
    item_id varchar(64) not null references creative_catalog_item (id) on delete cascade,
    submission_id varchar(128),
    node_id varchar(128),
    created_at timestamptz not null default now()
);

create unique index if not exists creative_catalog_usage_submission_item_uidx
    on creative_catalog_usage (submission_id, item_id)
    where submission_id is not null and submission_id <> '';

create index if not exists creative_catalog_usage_user_kind_idx
    on creative_catalog_usage (user_id, created_at desc);
