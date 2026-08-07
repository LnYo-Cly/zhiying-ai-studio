-- Replace the old product abbreviation prefix with bounded-context table names.
-- ALTER TABLE ... RENAME preserves rows, foreign keys, indexes and sequences.

alter table zy_users rename to identity_user;
alter table zy_user_credentials rename to identity_user_credential;
alter table zy_email_verifications rename to identity_email_verification;

alter table zy_projects rename to studio_project;
alter table zy_project_workspaces rename to studio_project_workspace;

alter table zy_assets rename to library_asset;
alter table zy_asset_files rename to library_asset_file;

alter table zy_feature_flags rename to operations_feature_flag;
alter table zy_audit_logs rename to operations_audit_log;

alter table zy_agent_sessions rename to agent_session;
alter table zy_agent_messages rename to agent_message;
alter table zy_agent_runs rename to agent_run;
alter table zy_agent_ask_user rename to agent_user_question;
alter table zy_agent_memory_snapshots rename to agent_memory_snapshot;

alter table zy_provider rename to ai_provider;
alter table zy_model_catalog rename to ai_model_catalog;

alter table zy_subscription_plan rename to billing_subscription_plan;
alter table zy_user_subscription rename to billing_user_subscription;
alter table zy_credit_account rename to billing_credit_account;
alter table zy_credit_ledger rename to billing_credit_ledger;
alter table zy_payment_order rename to billing_payment_order;

alter table zy_composer_quote rename to composer_quote;
alter table zy_composer_submission rename to composer_submission;
