-- V43: 工作区保存者（协作 P0）——「他人正在编辑」提示显示具体的人而非笼统的「队友」。
alter table studio_project_workspace add column if not exists updated_by varchar(40) references identity_user(id) on delete set null;

update studio_project_workspace w
set updated_by = p.owner_user_id
from studio_project p
where p.id = w.project_id and w.updated_by is null;
