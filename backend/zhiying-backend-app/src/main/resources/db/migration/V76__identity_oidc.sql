-- Y6-PR1（docs/design/oidc-login.md §4.1 原样落地）
-- identity_oidc_provider：实例级 IdP 配置；identity_external_account：外部身份映射。
--
-- 身份真键是 (issuer, subject)，不是 (provider_id, subject)：sub 只在同一 issuer 内唯一。
-- provider_id 冗余存只为"停用/删除提供方时能定位行"，不参与唯一性（裁决 #14）。
-- on delete restrict：挂着外部身份的提供方不能被删除，只能停用。

create table identity_oidc_provider (
    id                    varchar(40)  primary key,          -- 'oidp_' + uuid
    code                  varchar(40)  not null unique,     -- URL 片段：corp-keycloak / workday
    display_name          varchar(120) not null,
    issuer                varchar(255) not null,            -- 规范化后的 issuer（无尾斜杠）
    client_id             varchar(255) not null,
    client_secret_cipher  text,                             -- AES/GCM 密文；公共客户端可为 null
    scopes                varchar(255) not null default 'openid email profile',
    signing_algs          varchar(120) not null default 'RS256',
    allowed_email_domains varchar(500),                     -- 逗号分隔；null/空 = 不限制
    enforce_for_domains   varchar(500),                     -- 这些域禁用密码登录
    auto_provision        boolean      not null default false,
    email_link_mode       varchar(16)  not null default 'manual'
                          check (email_link_mode in ('manual','auto')),
    default_role          varchar(32)  not null default 'user'
                          check (default_role in ('user','staff')),
    fetch_userinfo        boolean      not null default false,
    enabled               boolean      not null default false,
    created_at            timestamptz  not null default now(),
    updated_at            timestamptz  not null default now()
);

create table identity_external_account (
    id             varchar(40)  primary key,                -- 'ext_' + uuid
    provider_id    varchar(40)  not null references identity_oidc_provider(id) on delete restrict,
    issuer         varchar(255) not null,                   -- 冗余存储：issuer 是身份键的一半
    subject        varchar(255) not null,                   -- ID Token 的 sub
    user_id        varchar(40)  not null references identity_user(id) on delete cascade,
    email          varchar(320),                            -- 最近一次看到的邮箱，仅供展示/审计
    email_verified boolean      not null default false,
    linked_at      timestamptz  not null default now(),
    last_login_at  timestamptz,
    constraint identity_external_account_issuer_subject_key unique (issuer, subject)
);

create index identity_external_account_user_idx on identity_external_account (user_id);
