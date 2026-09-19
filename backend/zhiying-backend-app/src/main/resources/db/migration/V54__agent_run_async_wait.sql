-- H4: agent runs can park on a durable Wait(ASYNC_OPERATION) while a generation
-- task runs; resume_async marks the continuation turn created when the poller
-- delivers the terminal task result into the wait.

alter table agent_run drop constraint zy_agent_runs_status_check;
alter table agent_run add constraint zy_agent_runs_status_check
    check (status in ('queued', 'running', 'waiting_user', 'waiting_approval',
                      'waiting_async', 'succeeded', 'failed', 'cancelled'));

alter table agent_run drop constraint zy_agent_runs_trigger_check;
alter table agent_run add constraint zy_agent_runs_trigger_check
    check (trigger_kind in ('user_message', 'resume_ask_user', 'resume_approval',
                            'resume_async', 'opening', 'system'));
