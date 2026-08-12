-- 支付订单表：记录每笔充值/订阅订单的生命周期。
-- status 流转：pending → paid（成功）| failed | cancelled | refunded

create table zy_payment_order (
    id varchar(40) primary key,
    user_id varchar(40) not null references zy_users(id) on delete cascade,
    amount_cents int not null,
    credits int not null,
    plan_id varchar(64),
    status varchar(32) not null default 'pending',
    gateway varchar(64) not null default 'epay',
    gateway_order_id varchar(128),
    gateway_pay_url varchar(512),
    gateway_callback_data text,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    completed_at timestamptz,
    constraint zy_payment_status_check check (status in ('pending', 'paid', 'failed', 'cancelled', 'refunded'))
);

create index zy_payment_order_user_idx on zy_payment_order (user_id, created_at desc);
