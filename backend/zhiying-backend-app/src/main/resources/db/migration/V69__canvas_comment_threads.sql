-- V69: 画布评论审阅闭环——一层回复、指派人、解决人。只加列，不改 V48 列语义。
alter table canvas_comment add column if not exists parent_id varchar(40);
alter table canvas_comment add column if not exists assignee_user_id varchar(40);
alter table canvas_comment add column if not exists resolved_by_user_id varchar(40);

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'fk_canvas_comment_parent') then
        alter table canvas_comment
            add constraint fk_canvas_comment_parent foreign key (parent_id)
            references canvas_comment(id) on delete cascade;
    end if;
    if not exists (select 1 from pg_constraint where conname = 'fk_canvas_comment_assignee') then
        alter table canvas_comment
            add constraint fk_canvas_comment_assignee foreign key (assignee_user_id)
            references identity_user(id) on delete set null;
    end if;
end $$;

create index if not exists idx_canvas_comment_parent on canvas_comment (parent_id);
