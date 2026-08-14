-- LLM usage aggregation (per user/provider/model/day). Complements zy_credit_ledger
-- (which holds cost) with raw token + latency rollup that the ledger does not store.
-- Raw per-request events live in-memory (ring buffer); this table is the durable aggregate.
create table llm_usage_daily (
    user_id        varchar(40)  not null,                 -- coalesced to 'unknown' when absent
    provider_id    varchar(64)  not null default '',
    model_id       varchar(64)  not null default '',
    day            date         not null,
    request_count  int          not null default 0,
    input_tokens   bigint       not null default 0,
    output_tokens  bigint       not null default 0,
    cache_tokens   bigint       not null default 0,       -- reserved (TODO: wire cache tokens)
    error_count    int          not null default 0,
    latency_ms_sum bigint       not null default 0,
    latency_ms_max bigint       not null default 0,
    constraint llm_usage_daily_uniq unique (user_id, provider_id, model_id, day)
);

create index llm_usage_daily_day_idx  on llm_usage_daily (day desc);
create index llm_usage_daily_user_idx on llm_usage_daily (user_id, day desc);
