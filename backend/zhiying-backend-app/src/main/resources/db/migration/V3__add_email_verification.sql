alter table zy_users
    drop constraint zy_users_status_check;

alter table zy_users
    add constraint zy_users_status_check check (status in ('pending_email', 'active', 'disabled'));

create table zy_email_verifications (
    id varchar(40) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    email varchar(320) not null,
    token_hash varchar(64) not null unique,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null
);

create index zy_email_verifications_user_idx
    on zy_email_verifications (user_id, created_at desc);
