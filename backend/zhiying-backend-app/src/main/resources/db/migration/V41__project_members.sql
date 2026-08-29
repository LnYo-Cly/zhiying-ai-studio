-- V41: 项目成员（P0 权限地基）
-- 显式成员只有 editor/viewer 两档；owner 唯一来源是 studio_project.owner_user_id，
-- 由视图 union 出来——零回填、零触发器，未来所有权转移自动生效。
create table if not exists studio_project_member (
    id varchar(40) primary key,
    project_id varchar(40) not null references studio_project(id) on delete cascade,
    user_id varchar(40) not null references identity_user(id) on delete cascade,
    role varchar(16) not null check (role in ('editor', 'viewer')),
    invited_by varchar(40) references identity_user(id) on delete set null,
    created_at timestamptz not null default now(),
    unique (project_id, user_id)
);

create index if not exists idx_project_member_user on studio_project_member(user_id);

-- 单次查询判定「用户对项目的角色」；owner > editor > viewer。
create or replace view v_project_access as
select p.id as project_id,
       p.owner_user_id as user_id,
       'owner'::varchar(16) as role
from studio_project p
where p.deleted_at is null
union all
select m.project_id,
       m.user_id,
       m.role
from studio_project_member m
join studio_project p on p.id = m.project_id and p.deleted_at is null;
