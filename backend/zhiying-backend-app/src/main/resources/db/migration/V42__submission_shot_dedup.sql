-- V42: 生成去重（协作 P0）——同镜活跃生成唯一，防两人对同一镜各点一次生成双倍扣费。
-- project_id/shot_node_id 不经 Java 实体，insert SQL 直接从 draft_json 提取（顶层 projectId/nodeId）。
alter table composer_submission add column if not exists project_id varchar(40);
alter table composer_submission add column if not exists shot_node_id varchar(64);

update composer_submission
set project_id = draft_json ->> 'projectId',
    shot_node_id = draft_json ->> 'nodeId'
where project_id is null
  and draft_json is not null;

create unique index if not exists uq_submission_active_shot
    on composer_submission (project_id, shot_node_id)
    where status in ('queued', 'running') and shot_node_id is not null;

create index if not exists idx_submission_active_project
    on composer_submission (project_id)
    where status in ('queued', 'running');
