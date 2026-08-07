-- Additive only: existing workspace, asset and generation rows remain readable.

alter table generation_task
    add column if not exists owner_user_id varchar(40) references zy_users(id) on delete restrict,
    add column if not exists submission_started_at timestamptz,
    add column if not exists submission_lease_until timestamptz;

create index if not exists generation_task_owner_visible_idx
    on generation_task (owner_user_id, updated_at desc);

create index if not exists generation_task_submission_recovery_idx
    on generation_task (status, submission_lease_until)
    where status = 'queued' and submission_started_at is not null;

alter table zy_asset_files
    add column if not exists parent_file_id varchar(40) references zy_asset_files(id) on delete restrict,
    add column if not exists source_kind varchar(32) not null default 'legacy',
    add column if not exists generation_task_id varchar(64) references generation_task(task_id) on delete set null,
    add column if not exists candidate_id varchar(120);

alter table zy_asset_files
    add constraint zy_asset_files_source_kind_check
    check (source_kind in ('legacy', 'upload', 'generated', 'derived'));

create index if not exists zy_asset_files_lineage_idx
    on zy_asset_files (asset_id, created_at desc);

create index if not exists zy_asset_files_parent_idx
    on zy_asset_files (parent_file_id)
    where parent_file_id is not null;
