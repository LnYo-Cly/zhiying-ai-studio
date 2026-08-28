-- V45: 站内通知（P2 协作礼仪）：被邀请/被移除/生成完成——异步感知的最小闭环。
create table if not exists user_notification (
    id varchar(40) primary key,
    user_id varchar(40) not null references identity_user(id) on delete cascade,
    type varchar(32) not null,
    title varchar(200) not null,
    body varchar(500),
    project_id varchar(40),
    read_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists idx_notification_user_unread
    on user_notification (user_id, created_at desc)
    where read_at is null;

create index if not exists idx_notification_user_recent
    on user_notification (user_id, created_at desc);
