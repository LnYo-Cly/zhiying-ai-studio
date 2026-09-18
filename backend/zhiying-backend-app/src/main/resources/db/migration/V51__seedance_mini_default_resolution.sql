-- seedance-2.0-mini 上游（notoken/Doubao 方言）只收 480p/720p，服务端缺省分辨率不在其列，
-- 缺省值由 ai_model_catalog.metadata_json.defaultResolution 承载，case 层在 shot 缺省时注入。
update ai_model_catalog
set metadata_json = metadata_json || '{"defaultResolution":"720p"}'::jsonb
where id = 'seedance-2.0-mini';
