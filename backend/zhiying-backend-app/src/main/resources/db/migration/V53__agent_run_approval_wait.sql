-- H3: agent runs can park on a durable Wait(APPROVAL); resume_approval marks the
-- continuation turn created when the host delivers the user's decision.

alter table agent_run drop constraint zy_agent_runs_status_check;
alter table agent_run add constraint zy_agent_runs_status_check
    check (status in ('queued', 'running', 'waiting_user', 'waiting_approval',
                      'succeeded', 'failed', 'cancelled'));

alter table agent_run drop constraint zy_agent_runs_trigger_check;
alter table agent_run add constraint zy_agent_runs_trigger_check
    check (trigger_kind in ('user_message', 'resume_ask_user', 'resume_approval',
                            'opening', 'system'));
