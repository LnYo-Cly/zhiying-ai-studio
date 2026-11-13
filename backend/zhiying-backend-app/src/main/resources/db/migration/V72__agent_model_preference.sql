-- Y3-PR4: per-user, per-model thinking preference (survives session archive/rebuild).
create table agent_model_preference (
    user_id varchar(40) not null references identity_user(id) on delete cascade,
    model_id varchar(64) not null,
    thinking_level varchar(16) not null default 'MEDIUM',
    updated_at timestamptz not null,
    primary key (user_id, model_id),
    constraint agent_model_preference_level_check
        check (thinking_level in ('OFF', 'LOW', 'MEDIUM', 'HIGH'))
);
