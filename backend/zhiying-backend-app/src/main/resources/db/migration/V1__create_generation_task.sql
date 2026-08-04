create table generation_task (
    task_id uuid primary key,
    project_id varchar(128) not null,
    shot_id varchar(128) not null,
    idempotency_key varchar(255) not null,
    request_fingerprint varchar(64) not null,
    model varchar(32) not null,
    status varchar(32) not null,
    candidate_count smallint not null,
    provider_task_id varchar(255),
    request_payload jsonb not null,
    candidates jsonb not null default '[]'::jsonb,
    error_payload jsonb,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    completed_at timestamptz,
    constraint generation_task_idempotency_unique unique (project_id, idempotency_key),
    constraint generation_task_model_check check (model in ('seedance', 'kling')),
    constraint generation_task_status_check check (status in ('queued', 'submitted', 'running', 'succeeded', 'failed', 'cancelled')),
    constraint generation_task_candidate_count_check check (candidate_count between 1 and 4)
);

create index generation_task_project_status_idx
    on generation_task (project_id, status, updated_at desc);
