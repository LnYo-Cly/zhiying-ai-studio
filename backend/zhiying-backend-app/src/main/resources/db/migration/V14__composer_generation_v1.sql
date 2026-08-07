-- Composer v1 quotes/submissions. Provider-private payloads are intentionally not modeled.

alter table zy_model_catalog drop constraint if exists zy_model_catalog_modality_check;
alter table zy_model_catalog
    add constraint zy_model_catalog_modality_check
    check (modality in ('chat', 'image', 'video', 'audio', 'embedding'));

insert into zy_model_catalog
    (id, modality, provider_id, protocol, display_name, supports_vision, supports_tools,
     enabled, metadata_json, credit_cost, min_model_tier)
values
    ('gpt-5.6-sol', 'chat', 'specai', 'openai_chat_completions', 'SpecAI 文本模型', false, false, true,
     '{"source":"composer-v1","composerCapabilities":{"supportedOperations":["generate","translate","polish","rewrite"],"supportedReferenceSlots":["reference","text","image","audio","style"],"maxPromptCharacters":20000}}'::jsonb,
     1, 'free')
on conflict (id) do nothing;

create table zy_composer_quote (
    quote_id varchar(64) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    client_request_id varchar(160) not null,
    draft_fingerprint varchar(64) not null,
    draft_json jsonb not null,
    project_id varchar(40) not null references zy_projects(id) on delete cascade,
    node_id varchar(128) not null,
    model_id varchar(128) not null,
    modality varchar(16) not null,
    operation varchar(16) not null,
    estimated_credits int not null,
    balance int not null,
    expires_at timestamptz not null,
    warnings_json jsonb not null default '[]'::jsonb,
    created_at timestamptz not null,
    constraint zy_composer_quote_modality_check check (modality in ('text', 'image', 'video', 'audio')),
    constraint zy_composer_quote_operation_check check (operation in ('generate', 'translate', 'polish', 'rewrite')),
    constraint zy_composer_quote_credits_check check (estimated_credits >= 0 and balance >= 0),
    unique (user_id, client_request_id)
);

create index zy_composer_quote_expiry_idx on zy_composer_quote (user_id, expires_at);

create table zy_composer_submission (
    submission_id varchar(64) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    client_request_id varchar(160) not null,
    quote_id varchar(64) not null references zy_composer_quote(quote_id) on delete restrict,
    draft_fingerprint varchar(64) not null,
    draft_json jsonb not null,
    status varchar(16) not null,
    modality varchar(16) not null,
    task_id varchar(128),
    reserved_credits int not null default 0,
    result_json jsonb not null default '{}'::jsonb,
    error_code varchar(64),
    error_message text,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_composer_submission_status_check check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    constraint zy_composer_submission_modality_check check (modality in ('text', 'image', 'video', 'audio')),
    constraint zy_composer_submission_credits_check check (reserved_credits >= 0),
    unique (user_id, client_request_id)
);

create index zy_composer_submission_user_updated_idx
    on zy_composer_submission (user_id, updated_at desc);
