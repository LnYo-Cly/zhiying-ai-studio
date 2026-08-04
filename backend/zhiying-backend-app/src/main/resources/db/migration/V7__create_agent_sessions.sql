-- Multi-user studio agent sessions + run ledger (isolation by user_id + workspace_id)

create table zy_agent_sessions (
    id varchar(40) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    workspace_id varchar(64) not null,
    project_id varchar(64),
    title varchar(160) not null default '创作会话',
    status varchar(32) not null default 'active',
    provider_id varchar(64) not null,
    model_id varchar(128) not null,
    protocol varchar(32) not null default 'anthropic_messages',
    ai4j_session_id varchar(80),
    metadata_json jsonb not null default '{}'::jsonb,
    last_message_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_agent_sessions_status_check check (status in ('active', 'archived', 'closed')),
    constraint zy_agent_sessions_protocol_check check (protocol in ('anthropic_messages', 'openai_chat_completions', 'openai_responses'))
);

create unique index zy_agent_sessions_user_workspace_active_uidx
    on zy_agent_sessions (user_id, workspace_id)
    where status = 'active';

create index zy_agent_sessions_user_updated_idx
    on zy_agent_sessions (user_id, updated_at desc);

create table zy_agent_messages (
    id varchar(40) primary key,
    session_id varchar(40) not null references zy_agent_sessions(id) on delete cascade,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    role varchar(32) not null,
    content_json jsonb not null,
    token_input int,
    token_output int,
    created_at timestamptz not null,
    constraint zy_agent_messages_role_check check (role in ('user', 'assistant', 'tool', 'system', 'ask_user'))
);

create index zy_agent_messages_session_created_idx
    on zy_agent_messages (session_id, created_at);

create table zy_agent_runs (
    id varchar(40) primary key,
    session_id varchar(40) not null references zy_agent_sessions(id) on delete cascade,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    status varchar(32) not null,
    trigger_kind varchar(32) not null,
    request_json jsonb not null default '{}'::jsonb,
    result_json jsonb,
    error_code varchar(64),
    error_message text,
    started_at timestamptz not null,
    finished_at timestamptz,
    constraint zy_agent_runs_status_check check (status in ('queued', 'running', 'waiting_user', 'succeeded', 'failed', 'cancelled')),
    constraint zy_agent_runs_trigger_check check (trigger_kind in ('user_message', 'resume_ask_user', 'opening', 'system'))
);

create index zy_agent_runs_session_started_idx
    on zy_agent_runs (session_id, started_at desc);

create table zy_agent_ask_user (
    id varchar(40) primary key,
    run_id varchar(40) not null references zy_agent_runs(id) on delete cascade,
    session_id varchar(40) not null references zy_agent_sessions(id) on delete cascade,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    request_json jsonb not null,
    answer_json jsonb,
    status varchar(32) not null default 'pending',
    created_at timestamptz not null,
    answered_at timestamptz,
    constraint zy_agent_ask_user_status_check check (status in ('pending', 'answered', 'cancelled', 'expired'))
);

create index zy_agent_ask_user_session_status_idx
    on zy_agent_ask_user (session_id, status);

create table zy_agent_memory_snapshots (
    id varchar(40) primary key,
    session_id varchar(40) not null references zy_agent_sessions(id) on delete cascade,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    snapshot_json jsonb not null,
    summary text,
    created_at timestamptz not null
);

create index zy_agent_memory_snapshots_session_created_idx
    on zy_agent_memory_snapshots (session_id, created_at desc);

-- model catalog (runtime config can override; table is product catalog + pricing hooks)
create table zy_model_catalog (
    id varchar(64) primary key,
    modality varchar(32) not null,
    provider_id varchar(64) not null,
    protocol varchar(32) not null,
    display_name varchar(120) not null,
    context_window_tokens int,
    supports_vision boolean not null default false,
    supports_tools boolean not null default true,
    unit_price_input numeric(12, 6),
    unit_price_output numeric(12, 6),
    zhiying_credit_per_1k_in numeric(12, 4),
    zhiying_credit_per_1k_out numeric(12, 4),
    enabled boolean not null default true,
    metadata_json jsonb not null default '{}'::jsonb,
    constraint zy_model_catalog_modality_check check (modality in ('chat', 'image', 'video', 'embedding')),
    constraint zy_model_catalog_protocol_check check (protocol in ('anthropic_messages', 'openai_chat_completions', 'openai_responses', 'provider_native'))
);

create index zy_model_catalog_modality_enabled_idx
    on zy_model_catalog (modality, enabled);

insert into zy_model_catalog (id, modality, provider_id, protocol, display_name, context_window_tokens, supports_vision, supports_tools, enabled, metadata_json)
values
('minimax-m3', 'chat', 'minimax', 'anthropic_messages', 'MiniMax M3', null, false, true, true, '{"source":"user-coding-plan"}'::jsonb),
('minimax-2.7', 'chat', 'minimax', 'anthropic_messages', 'MiniMax 2.7', null, false, true, true, '{"source":"user-coding-plan"}'::jsonb),
('glm-5.1', 'chat', 'glm', 'anthropic_messages', 'GLM 5.1', null, false, true, true, '{"source":"user-coding-plan"}'::jsonb),
('glm-4.7', 'chat', 'glm', 'anthropic_messages', 'GLM 4.7', null, false, true, true, '{"source":"user-coding-plan"}'::jsonb),
('seedance-2.0', 'video', 'chatfire', 'provider_native', 'Seedance 2.0', null, false, false, true, '{"via":"ai4j-video"}'::jsonb),
('gpt-image-2', 'image', 'chatfire', 'provider_native', 'GPT Image 2', null, true, false, false, '{"via":"ai4j-image","enabled_when_key_ready":true}'::jsonb),
('nano-banana', 'image', 'chatfire', 'provider_native', 'Nano Banana', null, true, false, false, '{"via":"ai4j-image","enabled_when_key_ready":true}'::jsonb);
