-- V48: 画布评论（P2）：异步协作留言，锚定节点或画布坐标。
-- Figma 决策：评论不进画布协作协议（性能/离线/安全 tradeoff 不同），独立 REST。
create table if not exists canvas_comment (
    id varchar(40) primary key,
    project_id varchar(40) not null references studio_project(id) on delete cascade,
    author_user_id varchar(40) not null references identity_user(id) on delete cascade,
    /** 锚定节点（可空 = 锚定画布坐标） */
    node_id varchar(64),
    canvas_x double precision not null default 0,
    canvas_y double precision not null default 0,
    body varchar(1000) not null,
    resolved_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists idx_canvas_comment_project
    on canvas_comment (project_id, created_at desc);
