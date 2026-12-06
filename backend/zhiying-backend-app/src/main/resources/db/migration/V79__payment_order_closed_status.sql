-- V11__payment_orders.sql 仅放行 pending/paid/failed/cancelled/refunded，遗漏管理台关单使用的 closed，
-- 且缺少 gateway_order_id 唯一索引。补齐状态检查约束与网关订单号唯一索引。

alter table billing_payment_order
    drop constraint if exists zy_payment_status_check;

alter table billing_payment_order
    add constraint zy_payment_status_check
        check (status in ('pending', 'paid', 'failed', 'cancelled', 'closed', 'refunded'));

create unique index if not exists billing_payment_order_gateway_order_id_uidx
    on billing_payment_order (gateway_order_id)
    where gateway_order_id is not null;
