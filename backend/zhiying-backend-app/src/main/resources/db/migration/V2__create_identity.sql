create table zy_users (
    id varchar(40) primary key,
    email varchar(320) not null,
    email_normalized varchar(320) not null unique,
    display_name varchar(80) not null,
    status varchar(32) not null default 'active',
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_users_status_check check (status in ('active', 'disabled'))
);

create table zy_user_credentials (
    user_id varchar(40) primary key references zy_users(id) on delete cascade,
    password_hash varchar(255) not null,
    password_updated_at timestamptz not null
);

create index zy_users_email_normalized_idx
    on zy_users (email_normalized);
