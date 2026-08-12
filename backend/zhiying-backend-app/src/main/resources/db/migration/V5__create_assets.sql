create table zy_assets (
    id varchar(40) primary key,
    project_id varchar(40) not null references zy_projects(id) on delete restrict,
    owner_user_id varchar(40) not null references zy_users(id) on delete restrict,
    type varchar(32) not null,
    name varchar(120) not null,
    status varchar(32) not null default 'active',
    tags jsonb not null default '[]'::jsonb,
    metadata jsonb not null default '{}'::jsonb,
    storage_uri varchar(512),
    preview_uri varchar(512),
    deleted_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_assets_type_check check (type in (
        'character', 'scene', 'reference_image', 'prop', 'costume',
        'voice', 'audio', 'video', 'other'
    )),
    constraint zy_assets_status_check check (status in ('active', 'archived'))
);

create index zy_assets_project_visible_idx
    on zy_assets (project_id, updated_at desc)
    where deleted_at is null;

create index zy_assets_owner_visible_idx
    on zy_assets (owner_user_id, updated_at desc)
    where deleted_at is null;

create table zy_asset_files (
    id varchar(40) primary key,
    asset_id varchar(40) not null references zy_assets(id) on delete cascade,
    kind varchar(32) not null,
    storage_uri varchar(512) not null,
    checksum_sha256 varchar(64) not null,
    size_bytes bigint not null,
    original_filename varchar(255) not null,
    content_type varchar(160),
    created_at timestamptz not null,
    constraint zy_asset_files_kind_check check (kind in ('original', 'preview', 'other'))
);

create index zy_asset_files_asset_created_idx
    on zy_asset_files (asset_id, created_at asc);
