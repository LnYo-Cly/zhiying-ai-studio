create table zy_projects (
    id varchar(40) primary key,
    owner_user_id varchar(40) not null references zy_users(id) on delete restrict,
    title varchar(120) not null,
    description varchar(1000),
    status varchar(32) not null default 'active',
    deleted_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint zy_projects_status_check check (status in ('active', 'archived'))
);

create index zy_projects_owner_visible_idx
    on zy_projects (owner_user_id, updated_at desc)
    where deleted_at is null;

create index zy_projects_owner_title_idx
    on zy_projects (owner_user_id, title)
    where deleted_at is null;
