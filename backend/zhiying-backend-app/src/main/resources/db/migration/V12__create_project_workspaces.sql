create table zy_project_workspaces (
    project_id varchar(40) primary key references zy_projects(id) on delete cascade,
    document_json jsonb not null,
    revision bigint not null default 1,
    updated_at timestamptz not null,
    constraint zy_project_workspaces_revision_check check (revision > 0)
);
