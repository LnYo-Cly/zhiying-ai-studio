-- K4 节点级媒体版本历史：按 project_id + shot_node_id 取成功提交（created_at 倒序，最近 N 条）。
-- V42 的部分索引只覆盖 queued/running，这里补 succeeded 的部分索引，避免历史弹窗全表扫描。
create index if not exists idx_composer_submission_node_history
    on composer_submission (project_id, shot_node_id, created_at desc)
    where status = 'succeeded' and shot_node_id is not null;
