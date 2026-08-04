-- generation_task (V1) predates the service that writes it. Two mismatches kept the table
-- unused behind InMemoryGenerationTaskRepository:
--   * task_id was uuid, but ids follow the repo-wide prefixed convention (gen_<uuid>),
--     matching ses_/run_/msg_/ask_ elsewhere. Keep the convention, widen the column.
--   * request_payload was NOT NULL with no default, but the repository persists a domain
--     record that does not carry the raw request; request_fingerprint already pins identity.
-- No foreign keys reference this table and it has never been written to.

alter table generation_task
    alter column task_id type varchar(64) using task_id::text;

alter table generation_task
    alter column request_payload set default '{}'::jsonb;
