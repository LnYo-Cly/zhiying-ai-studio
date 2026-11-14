-- Y7-PR1: explicit generation batch domain.
-- generation_task.task_id is varchar(64) after V9 (it started as uuid in V1), so the
-- item FK references the current varchar column. project_id intentionally has no FK:
-- generation_task.project_id is free-form (agent sessions may not be project-bound and
-- the agent fallback is 'project_agent'), so a studio_project FK would reject valid rows.

create table generation_batch (
    batch_id varchar(64) primary key,
    project_id varchar(128) not null,
    workspace_id varchar(64) not null,
    session_id varchar(40) not null references agent_session(id) on delete cascade,
    owner_user_id varchar(40) not null references identity_user(id) on delete cascade,
    approval_wait_id varchar(80) not null,
    status varchar(16) not null,
    item_count int not null,
    selected_count int not null,
    total_credits int not null default 0,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint generation_batch_wait_uq unique (approval_wait_id),
    constraint generation_batch_status_check
        check (status in ('queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled')),
    constraint generation_batch_counts_check
        check (item_count >= 0 and selected_count >= 0 and selected_count <= item_count)
);

create index generation_batch_owner_idx
    on generation_batch (owner_user_id, updated_at desc);
create index generation_batch_session_idx
    on generation_batch (session_id, updated_at desc);

create table generation_batch_item (
    batch_id varchar(64) not null references generation_batch(batch_id) on delete cascade,
    item_index int not null,
    original_request_json jsonb not null,
    effective_request_json jsonb not null,
    overrides_json jsonb,
    selected boolean not null default true,
    status varchar(16) not null,
    current_task_id varchar(64) references generation_task(task_id) on delete set null,
    error_json jsonb,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    primary key (batch_id, item_index),
    constraint generation_batch_item_status_check
        check (status in ('pending', 'queued', 'submitted', 'running',
                          'succeeded', 'failed', 'cancelled', 'not_selected')),
    constraint generation_batch_item_index_check check (item_index >= 0)
);

create unique index generation_batch_item_task_uq
    on generation_batch_item (current_task_id)
    where current_task_id is not null;
create index generation_batch_item_status_idx
    on generation_batch_item (batch_id, status);

alter table agent_approval_resolution
    add column if not exists batch_id varchar(64),
    add column if not exists effective_arguments_json jsonb,
    add column if not exists overrides_json jsonb;
create index if not exists agent_approval_resolution_batch_idx
    on agent_approval_resolution (batch_id);
