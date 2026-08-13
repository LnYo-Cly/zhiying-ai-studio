-- Fine-grained RBAC foundation: permission catalog + role->permission mapping.
-- Reuses identity_user.role (user/staff/admin) as the role key; the permission layer
-- is additive and does not alter existing role semantics.

create table sys_permission (
    permission_code varchar(64) primary key,
    name varchar(120) not null,
    module varchar(64) not null,
    description varchar(255),
    created_at timestamptz not null default now()
);

create table sys_role_permission (
    role varchar(32) not null,
    permission_code varchar(64) not null,
    created_at timestamptz not null default now(),
    constraint sys_role_permission_pkey primary key (role, permission_code)
);

create index sys_role_permission_role_idx on sys_role_permission (role);

-- Seed permission catalog
insert into sys_permission (permission_code, name, module, description) values
    ('*',                   '全部权限（通配）', 'system', '通配权限码，拥有全部权限'),
    ('admin:user:read',     '查看用户',         'admin',  '读取用户列表与明细'),
    ('admin:provider:read', '查看供应商',       'admin',  '读取 AI 供应商配置'),
    ('admin:plan:read',     '查看套餐',         'admin',  '读取订阅套餐'),
    ('admin:role:read',     '查看角色权限',     'admin',  '读取角色权限分配'),
    ('asset:write',         '写入资产',         'asset',  '创建或更新资产');

-- Seed role -> permission mapping. admin gets the wildcard; staff gets read-only samples.
insert into sys_role_permission (role, permission_code) values
    ('admin', '*'),
    ('staff', 'admin:provider:read'),
    ('staff', 'admin:plan:read');
