-- Y3-PR1: provider-reported cache / reasoning buckets per assistant turn.
-- Nullable on purpose: a channel that does not report a bucket stays NULL, never 0.
alter table agent_message
    add column cache_read_tokens int,
    add column cache_creation_tokens int,
    add column reasoning_tokens int;
