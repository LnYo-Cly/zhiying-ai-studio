-- Terminal resolutions of durable APPROVAL waits (task_d6e7cb2dfce3d0388cb4710416).
-- Pending waits live in the ai4j harness store and are dropped from the pending
-- view once resolved; this table is the queryable decision history (admin can
-- answer "who approved/rejected which proposal, when, on which run").
-- verdict vocabulary per task plan: approved | rejected | timeout | cancelled.
-- timeout has no writer today (approval waits carry no dueAt); the value is kept
-- in the check so a future wait-expiry path lands without another migration.

create table agent_approval_resolution (
    id bigint generated always as identity primary key,
    wait_id varchar(80) not null,
    session_id varchar(64) not null,
    user_id varchar(40) not null,
    -- the run that parked on the wait (null when the wait outlived its run row)
    run_id varchar(64),
    -- the resume_approval run minted by the delivery (null for cancelled/never-resumed)
    resume_run_id varchar(64),
    tool_name varchar(100),
    call_id varchar(100),
    -- verbatim tool-call arguments the decision applied to (approval card payload)
    arguments_json jsonb,
    verdict varchar(16) not null,
    note text,
    -- generation task id when an approved request_generation created one
    task_id varchar(64),
    -- host-apply receipt for workspace_propose_ops batches (frontend-computed)
    ops_applied integer,
    ops_skipped integer,
    skipped_kinds jsonb,
    decided_by varchar(40),
    wait_created_at timestamptz,
    resolved_at timestamptz not null,
    constraint agent_approval_resolution_verdict_check
        check (verdict in ('approved', 'rejected', 'timeout', 'cancelled'))
);

-- one terminal row per wait: duplicate delivery/cancel replays stay idempotent
create unique index agent_approval_resolution_wait_uq
    on agent_approval_resolution (wait_id);
create index agent_approval_resolution_session_idx
    on agent_approval_resolution (session_id, resolved_at desc);
create index agent_approval_resolution_user_idx
    on agent_approval_resolution (user_id, resolved_at desc);
create index agent_approval_resolution_resume_run_idx
    on agent_approval_resolution (resume_run_id);
