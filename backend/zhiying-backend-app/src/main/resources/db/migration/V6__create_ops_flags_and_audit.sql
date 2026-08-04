create table zy_feature_flags (
    key varchar(120) primary key,
    enabled boolean not null,
    scope jsonb not null default '{}'::jsonb,
    updated_by varchar(120),
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create table zy_audit_logs (
    id varchar(40) primary key,
    actor_user_id varchar(40),
    action varchar(120) not null,
    target varchar(160) not null,
    result varchar(40) not null,
    request_id varchar(80) not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null
);

create index zy_audit_logs_created_idx
    on zy_audit_logs (created_at desc);

create index zy_audit_logs_action_created_idx
    on zy_audit_logs (action, created_at desc);
