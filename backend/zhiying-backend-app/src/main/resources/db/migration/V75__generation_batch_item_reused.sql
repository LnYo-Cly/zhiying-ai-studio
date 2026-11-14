-- Y7-PR2: reuse hits have no worker that could wake the agent, so the batch summary
-- must say so. The flag is written when the approval transaction resolves the item
-- through the W4b reuse cache; it never changes afterwards.

alter table generation_batch_item
    add column if not exists reused boolean not null default false;
