-- studio-agent-api v1.1 §10.1/§11.1: message parts + agent trace span store

alter table agent_message
    add column parts_json jsonb;

-- ai4j TraceSpan rows exported per span; run_id/session_id come from span attributes
-- (ai4j ids), user_id is resolved from agent_session by ai4j_session_id.
create table agent_trace_span (
    id bigint generated always as identity primary key,
    trace_id varchar(64) not null,
    span_id varchar(64) not null,
    parent_span_id varchar(64),
    run_id varchar(64),
    session_id varchar(64),
    user_id varchar(40),
    name varchar(200) not null,
    type varchar(32) not null,
    status varchar(16) not null,
    error text,
    start_ms bigint not null,
    end_ms bigint,
    attributes jsonb not null default '{}'::jsonb,
    events jsonb not null default '[]'::jsonb,
    metrics jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index agent_trace_span_user_created_idx on agent_trace_span (user_id, created_at);
create index agent_trace_span_status_idx on agent_trace_span (status);
create index agent_trace_span_run_idx on agent_trace_span (run_id);
create index agent_trace_span_trace_idx on agent_trace_span (trace_id);
