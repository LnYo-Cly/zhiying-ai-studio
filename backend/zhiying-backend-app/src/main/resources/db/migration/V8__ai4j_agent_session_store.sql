-- ai4j JdbcAgentSessionStore table (Postgres-compatible; ai4j default uses CLOB)
create table if not exists ai4j_agent_session (
    session_id varchar(255) primary key,
    snapshot_json text,
    updated_at bigint
);
