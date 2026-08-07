-- Durable progress is an optional UI hint; status remains the state authority.
alter table composer_submission
    add column if not exists progress smallint not null default 0;

alter table composer_submission
    drop constraint if exists composer_submission_progress_check;

alter table composer_submission
    add constraint composer_submission_progress_check check (progress between 0 and 100);
