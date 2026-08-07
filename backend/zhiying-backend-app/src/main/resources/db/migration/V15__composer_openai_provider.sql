-- Composer text models use the database's OpenAI provider registration.
-- Keep the old provider id readable for already-created drafts, but make the
-- catalog row agree with the provider seeded by V10.
update zy_model_catalog
set provider_id = 'openai'
where id = 'gpt-5.6-sol'
  and provider_id = 'specai';
