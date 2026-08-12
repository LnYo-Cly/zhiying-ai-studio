alter table composer_submission
    add column if not exists attempt_count int not null default 0,
    add column if not exists lease_owner varchar(128),
    add column if not exists lease_until timestamptz,
    add column if not exists next_attempt_at timestamptz not null default now();

alter table composer_submission
    drop constraint if exists composer_submission_attempt_count_check;

alter table composer_submission
    add constraint composer_submission_attempt_count_check check (attempt_count >= 0);

create index if not exists idx_composer_submission_recovery
    on composer_submission (status, next_attempt_at, lease_until, created_at);
