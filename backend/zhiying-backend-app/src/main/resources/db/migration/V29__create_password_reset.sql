create table identity_password_reset (
    id varchar(64) primary key,
    user_id varchar(64) not null references identity_user(id) on delete cascade,
    token_hash varchar(64) not null,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null
);

create unique index identity_password_reset_token_idx
    on identity_password_reset (token_hash);
create index identity_password_reset_user_idx
    on identity_password_reset (user_id, created_at desc);
