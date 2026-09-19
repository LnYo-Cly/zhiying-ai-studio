-- User-level BYOK credentials: one key per (owner, platform). The provider resolver
-- substitutes these over platform-instance credentials when enabled (dec_E8F4D6E169105C16F3EB5013CA).
create table ai_user_credential (
    credential_id varchar(40) not null,
    owner_user_id varchar(40) not null,
    platform_code varchar(64) not null,
    base_url varchar(500),
    secret_ciphertext text not null,
    secret_last4 varchar(8) not null,
    enabled boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint pk_ai_user_credential primary key (credential_id),
    constraint uk_ai_user_credential_owner_platform unique (owner_user_id, platform_code),
    constraint fk_ai_user_credential_owner
        foreign key (owner_user_id) references identity_user(id) on delete cascade,
    constraint fk_ai_user_credential_platform
        foreign key (platform_code) references ai_platform(platform_code) on delete restrict
);

create index ai_user_credential_platform_idx
    on ai_user_credential (platform_code)
    where enabled;
