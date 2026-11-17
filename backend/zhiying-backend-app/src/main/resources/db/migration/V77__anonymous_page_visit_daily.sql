-- Y9-G13 匿名页面访问统计：只有自然日、粗粒度路由分组和 PV 计数。
-- 隐私红线（路线图 §6.2）：不存 IP、User-Agent、用户 ID、Cookie、邮箱或会话指纹；
-- route_group 由服务端白名单归一化，原始 URL / 动态 ID / 查询串永不落库。
create table operations_page_visit_daily (
    day         date        not null,
    route_group varchar(64) not null,
    pv_count    bigint      not null default 0,
    primary key (day, route_group)
);
