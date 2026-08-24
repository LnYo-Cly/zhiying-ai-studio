-- 成片合成任务：按镜序把已生成的镜头视频编译为一条成片 mp4
create table film_compile_task (
    id varchar(64) primary key,
    project_id varchar(64) not null,
    user_id varchar(64) not null,
    status varchar(16) not null default 'queued',
    error_code varchar(64),
    error_message text,
    result_video_uri varchar(512),
    result_asset_id varchar(64),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint film_compile_task_status_check check (status in ('queued', 'running', 'succeeded', 'failed'))
);

create index film_compile_task_project_idx on film_compile_task (project_id, created_at);
