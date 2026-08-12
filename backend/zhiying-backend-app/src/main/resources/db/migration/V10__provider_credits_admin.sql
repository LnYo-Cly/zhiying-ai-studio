-- Provider + Credits + Admin foundation.
-- One migration because the tables are tightly coupled (credit rules reference catalog,
-- providers reference nothing but are read by everything). Splitting would just create
-- a half-applied state that nothing can safely run in.

-- 1. User roles (admin端仅内部团队使用，普通用户不暴露)
alter table zy_users add column role varchar(32) not null default 'user';
alter table zy_users add constraint zy_users_role_check check (role in ('user', 'staff', 'admin'));

-- 2. Provider table: replaces application.yml provider config.
--    api_key_cipher = AES-GCM(provider master key from env, plaintext key).
create table zy_provider (
    id varchar(64) primary key,           -- 'minimax', 'glm', 'chatfire', 'happyapi', 'codex'
    display_name varchar(128) not null,
    base_url varchar(512) not null,
    api_key_cipher text not null,
    enabled boolean not null default true,
    sort_order int not null default 0,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

-- 3. Subscription plans (参考可灵/LibTV/小云雀的分层模式)
create table zy_subscription_plan (
    id varchar(64) primary key,           -- 'free', 'basic', 'pro', 'premium'
    name varchar(128) not null,
    price_cents int not null default 0,
    credits_monthly int not null default 0,
    model_tier varchar(32) not null default 'free',
    -- model_tier gates model access: free < basic < standard < premium
    max_concurrent_gen int not null default 1,
    enabled boolean not null default true,
    sort_order int not null default 0,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_plan_tier_check check (model_tier in ('free', 'basic', 'standard', 'premium'))
);

-- 4. User subscriptions
create table zy_user_subscription (
    user_id varchar(40) primary key references zy_users(id) on delete cascade,
    plan_id varchar(64) not null references zy_subscription_plan(id),
    status varchar(32) not null default 'active',
    started_at timestamptz not null,
    expires_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_sub_status_check check (status in ('active', 'expired', 'cancelled'))
);

-- 5. Credit account: wallet balance + frozen (pending settlements)
create table zy_credit_account (
    user_id varchar(40) primary key references zy_users(id) on delete cascade,
    balance int not null default 0,
    frozen int not null default 0,
    updated_at timestamptz not null,
    constraint zy_credit_balance_check check (balance >= 0),
    constraint zy_credit_frozen_check check (frozen >= 0)
);

-- 6. Credit ledger: immutable append-only transaction log.
--    (ref_type, ref_id) unique prevents double-charging on replay.
create table zy_credit_ledger (
    id varchar(40) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    type varchar(32) not null,
    amount int not null,                  -- positive = credit in, negative = credit out
    balance_after int not null,
    ref_type varchar(64),                 -- 'generation_task' | 'agent_turn' | 'grant' | 'adjust'
    ref_id varchar(128),
    note varchar(255),
    created_at timestamptz not null,
    constraint zy_ledger_type_check check (type in ('grant', 'freeze', 'settle', 'refund', 'expire', 'adjust', 'deduct')),
    constraint zy_ledger_ref_unique unique (ref_type, ref_id)
);

create index zy_credit_ledger_user_idx on zy_credit_ledger (user_id, created_at desc);

-- 7. Model pricing: per-invocation credit cost + minimum tier for access.
alter table zy_model_catalog add column credit_cost int not null default 1;
alter table zy_model_catalog add column min_model_tier varchar(32) not null default 'free';
alter table zy_model_catalog add constraint zy_catalog_tier_check check (min_model_tier in ('free', 'basic', 'standard', 'premium'));

-- 8. Seed default plans
insert into zy_subscription_plan (id, name, price_cents, credits_monthly, model_tier, max_concurrent_gen, enabled, sort_order, created_at, updated_at) values
('free',    '免费版',     0,     100,    'free',     1, true, 0, now(), now()),
('basic',   '基础版',     2900,  1000,   'basic',    2, true, 1, now(), now()),
('standard','标准版',     9900,  5000,   'standard', 3, true, 2, now(), now()),
('premium', '旗舰版',     29900, 20000,  'premium',  5, true, 3, now(), now());

-- 9. Seed model pricing on existing catalog rows
update zy_model_catalog set credit_cost = 1,   min_model_tier = 'free'     where modality = 'chat';
update zy_model_catalog set credit_cost = 10,  min_model_tier = 'basic'    where modality = 'image';
update zy_model_catalog set credit_cost = 50,  min_model_tier = 'standard' where modality = 'video';
