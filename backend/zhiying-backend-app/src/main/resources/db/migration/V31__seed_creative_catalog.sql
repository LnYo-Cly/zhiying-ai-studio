-- Seed ≥8 effect + ≥8 camera_move + ≥6 style_preset (preview_uri 用色值占位，FE 渲渐变)
insert into creative_catalog_item (
    id, kind, name, preview_uri, prompt_payload, author_id, author_name, commercial, tags, sort_rank, usage_count, status, model_constraints
) values
-- effects
('cat_fx_glitch', 'effect', '故障闪切', '#0ea5e9', '{"promptFragment":"digital glitch transitions, RGB split, hard cuts"}'::jsonb, 'official', '知影官方', true, '["科幻","节奏"]'::jsonb, 10, 1280, 'active', null),
('cat_fx_bloom', 'effect', '光晕绽放', '#f59e0b', '{"promptFragment":"soft bloom highlights, ethereal glow"}'::jsonb, 'official', '知影官方', true, '["氛围","梦幻"]'::jsonb, 20, 960, 'active', null),
('cat_fx_rain', 'effect', '雨幕粒子', '#38bdf8', '{"promptFragment":"cinematic rain particles, wet reflections"}'::jsonb, 'official', '知影官方', true, '["天气","写实"]'::jsonb, 30, 870, 'active', null),
('cat_fx_smoke', 'effect', '薄雾环绕', '#94a3b8', '{"promptFragment":"volumetric light fog, soft smoke layers"}'::jsonb, 'official', '知影官方', true, '["氛围"]'::jsonb, 40, 740, 'active', null),
('cat_fx_speed', 'effect', '速度线', '#ef4444', '{"promptFragment":"anime speed lines, motion energy"}'::jsonb, 'official', '知影官方', true, '["动作","二次元"]'::jsonb, 50, 1320, 'active', null),
('cat_fx_vhs', 'effect', 'VHS 复古', '#a855f7', '{"promptFragment":"VHS tape noise, retro scanlines"}'::jsonb, 'official', '知影官方', true, '["复古"]'::jsonb, 60, 510, 'active', null),
('cat_fx_spark', 'effect', '火花四溅', '#fb923c', '{"promptFragment":"sparks flying, metal impact flashes"}'::jsonb, 'official', '知影官方', true, '["动作"]'::jsonb, 70, 680, 'active', null),
('cat_fx_portal', 'effect', '空间裂隙', '#22d3ee', '{"promptFragment":"dimensional portal crack, energy rim light"}'::jsonb, 'official', '知影官方', true, '["科幻"]'::jsonb, 80, 420, 'active', null),
-- camera moves
('cat_cam_orbit', 'camera_move', '环绕运镜', '#6366f1', '{"promptFragment":"smooth orbital camera move around subject"}'::jsonb, 'official', '知影官方', true, '["展示"]'::jsonb, 10, 1540, 'active', null),
('cat_cam_push', 'camera_move', '缓慢推进', '#14b8a6', '{"promptFragment":"slow push-in toward subject, cinematic"}'::jsonb, 'official', '知影官方', true, '["叙事"]'::jsonb, 20, 1210, 'active', null),
('cat_cam_pull', 'camera_move', '后拉全景', '#0ea5e9', '{"promptFragment":"pull back reveal wide establishing shot"}'::jsonb, 'official', '知影官方', true, '["叙事"]'::jsonb, 30, 990, 'active', null),
('cat_cam_crane', 'camera_move', '升降摇臂', '#f97316', '{"promptFragment":"crane up reveal, elevated wide shot"}'::jsonb, 'official', '知影官方', true, '["史诗"]'::jsonb, 40, 860, 'active', null),
('cat_cam_track', 'camera_move', '横向跟拍', '#84cc16', '{"promptFragment":"lateral tracking shot following subject"}'::jsonb, 'official', '知影官方', true, '["动作"]'::jsonb, 50, 1100, 'active', null),
('cat_cam_fpv', 'camera_move', 'FPV 穿梭', '#e11d48', '{"promptFragment":"FPV drone fly-through, dynamic perspective"}'::jsonb, 'official', '知影官方', true, '["动感"]'::jsonb, 60, 760, 'active', null),
('cat_cam_hand', 'camera_move', '手持晃动', '#a3a3a3', '{"promptFragment":"subtle handheld camera shake, documentary feel"}'::jsonb, 'official', '知影官方', true, '["纪实"]'::jsonb, 70, 540, 'active', null),
('cat_cam_top', 'camera_move', '俯视环扫', '#8b5cf6', '{"promptFragment":"top-down circular pan over scene"}'::jsonb, 'official', '知影官方', true, '["展示"]'::jsonb, 80, 490, 'active', null),
-- styles
('cat_st_cinematic', 'style_preset', '电影调色', '#111827', '{"promptFragment":"cinematic color grade, teal and orange, film grain"}'::jsonb, 'official', '知影官方', true, '["电影"]'::jsonb, 10, 2100, 'active', null),
('cat_st_anime', 'style_preset', '日系动画', '#f472b6', '{"promptFragment":"Japanese anime style, clean lines, vibrant cel shading"}'::jsonb, 'official', '知影官方', true, '["二次元"]'::jsonb, 20, 1880, 'active', null),
('cat_st_noir', 'style_preset', '黑白黑色电影', '#525252', '{"promptFragment":"film noir black and white, high contrast shadows"}'::jsonb, 'official', '知影官方', true, '["复古"]'::jsonb, 30, 640, 'active', null),
('cat_st_watercolor', 'style_preset', '水彩插画', '#7dd3fc', '{"promptFragment":"soft watercolor illustration, paper texture"}'::jsonb, 'official', '知影官方', true, '["插画"]'::jsonb, 40, 920, 'active', null),
('cat_st_cyber', 'style_preset', '赛博霓虹', '#22d3ee', '{"promptFragment":"cyberpunk neon night, reflective wet streets"}'::jsonb, 'official', '知影官方', true, '["科幻"]'::jsonb, 50, 1450, 'active', null),
('cat_st_oil', 'style_preset', '古典油画', '#b45309', '{"promptFragment":"classical oil painting, rich brush strokes"}'::jsonb, 'official', '知影官方', true, '["艺术"]'::jsonb, 60, 710, 'active', null)
on conflict (id) do nothing;
