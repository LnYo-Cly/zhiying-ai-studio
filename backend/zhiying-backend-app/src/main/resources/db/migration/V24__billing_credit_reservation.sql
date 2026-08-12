-- Reservation-level ownership prevents one task from settling or refunding
-- another task's frozen credits. Existing freeze ledger rows are backfilled.
create table billing_credit_reservation (
    reservation_id varchar(64) primary key,
    user_id varchar(40) not null references identity_user(id) on delete cascade,
    freeze_ref_type varchar(64) not null,
    ref_id varchar(128) not null,
    amount int not null,
    status varchar(16) not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint billing_credit_reservation_status_check
        check (status in ('frozen', 'settled', 'refunded')),
    constraint billing_credit_reservation_amount_check check (amount > 0),
    constraint uk_billing_credit_reservation_ref unique (user_id, freeze_ref_type, ref_id)
);

create index idx_billing_credit_reservation_user_status
    on billing_credit_reservation (user_id, status, updated_at desc);

insert into billing_credit_reservation
    (reservation_id, user_id, freeze_ref_type, ref_id, amount, status, created_at, updated_at)
select left('res_' || md5(l.user_id || ':' || l.ref_type || ':' || l.ref_id), 64),
       l.user_id,
       l.ref_type,
       l.ref_id,
       abs(l.amount),
       case
           when exists (select 1 from billing_credit_ledger done
                        where done.type = 'settle'
                          and done.ref_id = l.ref_id
                          and done.ref_type = replace(l.ref_type, '_freeze', '_settle')) then 'settled'
           when exists (select 1 from billing_credit_ledger done
                        where done.type = 'refund'
                          and done.ref_id = l.ref_id
                          and done.ref_type = replace(l.ref_type, '_freeze', '_refund')) then 'refunded'
           else 'frozen'
       end,
       l.created_at,
       l.created_at
from billing_credit_ledger l
where l.type = 'freeze'
  and l.ref_type is not null
  and l.ref_id is not null
  and l.amount < 0
on conflict (user_id, freeze_ref_type, ref_id) do nothing;
