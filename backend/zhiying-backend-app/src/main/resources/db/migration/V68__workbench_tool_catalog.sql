-- creative-catalog-v1：kind 增加 workbench_tool（工作台工具目录）
-- 只放宽既有 check，不新建表族；promptPayload 形状由 Case 层在保存时校验。
alter table creative_catalog_item drop constraint if exists creative_catalog_item_kind_check;
alter table creative_catalog_item add constraint creative_catalog_item_kind_check
    check (kind in ('effect', 'camera_move', 'style_preset', 'workbench_tool'));

-- 12 个图片类工作台工具：名称、说明、提示词、槽位均为本任务自写，作者统一为官方账号，可无预览图。
insert into creative_catalog_item (
    id, kind, name, preview_uri, prompt_payload, author_id, author_name, commercial, tags, sort_rank, usage_count, status, model_constraints
) values
('cat_wb_cutout', 'workbench_tool', '一键净底', null,
 '{"promptTemplate":"Remove the background from the supplied image and keep only the main subject. Preserve the original silhouette, hair, fur and transparent edges; output the subject on a plain white background with no shadow, no extra object and no text.","inputContract":{"promptRequired":false,"slots":[{"key":"subject","name":"主体图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"白底商品图或人像抠图，边缘干净、无投影。"}}'::jsonb,
 'official', '知影官方', true, '["去背景","商品"]'::jsonb, 10, 860, 'active', null),

('cat_wb_linecolor', 'workbench_tool', '线稿着色', null,
 '{"promptTemplate":"Color the supplied line art while keeping every original line. Use flat, coherent colors, soft cel shading and a clean background; do not redraw or thicken the lines, do not add new characters or text.","inputContract":{"promptRequired":false,"slots":[{"key":"lineart","name":"线稿图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"保留原线稿的平涂上色稿，可继续用于立绘或分镜。"}}'::jsonb,
 'official', '知影官方', true, '["上色","插画"]'::jsonb, 20, 720, 'active', null),

('cat_wb_product_scene', 'workbench_tool', '产品入景', null,
 '{"promptTemplate":"Place the product from the first reference into the scene described in the prompt. Keep the product''s shape, color, material, logo placement and label text exactly; match the scene''s perspective, light direction and shadow so the product looks physically present. Do not invent product details.","inputContract":{"promptRequired":true,"slots":[{"key":"product","name":"产品图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true},{"key":"scene","name":"场景参考","mediaTypes":["image"],"minCount":0,"maxCount":1,"required":false}]},"resultExample":{"description":"产品出现在指定场景中的商业图，产品细节保持不变。"}}'::jsonb,
 'official', '知影官方', true, '["换场景","电商"]'::jsonb, 30, 640, 'active', null),

('cat_wb_product_hero', 'workbench_tool', '商品主图精修', null,
 '{"promptTemplate":"Turn the supplied product photo into a clean e-commerce hero image: keep the product identity and label text unchanged, remove distractions, use a soft neutral studio background, gentle key light and a natural contact shadow. Do not change the product''s proportions or add text.","inputContract":{"promptRequired":false,"slots":[{"key":"product","name":"产品图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"可直接上架的主图，主体清晰、背景干净。"}}'::jsonb,
 'official', '知影官方', true, '["主图","电商"]'::jsonb, 40, 590, 'active', null),

('cat_wb_outfit', 'workbench_tool', '人像换装', null,
 '{"promptTemplate":"Dress the person in the supplied portrait with the garment described in the prompt. Keep the person''s face, hairstyle, skin tone, body proportions and pose unchanged; fit the garment to the existing body, preserve fabric texture and folds, and match the original lighting. Do not alter identity or background.","inputContract":{"promptRequired":true,"slots":[{"key":"portrait","name":"人像图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true},{"key":"outfit","name":"服装参考","mediaTypes":["image"],"minCount":0,"maxCount":1,"required":false}]},"resultExample":{"description":"同一人物的换装效果，脸部与姿态保持一致。"}}'::jsonb,
 'official', '知影官方', true, '["换装","人像"]'::jsonb, 50, 540, 'active', null),

('cat_wb_restore', 'workbench_tool', '老照片修复', null,
 '{"promptTemplate":"Restore the supplied old photo: remove scratches, dust, stains and creases, recover natural skin and fabric texture, and keep the original composition, faces and expressions. Do not add people, objects or color that the source does not support; keep a subtle period grain.","inputContract":{"promptRequired":false,"slots":[{"key":"photo","name":"老照片","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"去划痕、补细节后的修复照，保留年代质感。"}}'::jsonb,
 'official', '知影官方', true, '["修复","老照片"]'::jsonb, 60, 480, 'active', null),

('cat_wb_room', 'workbench_tool', '室内改造', null,
 '{"promptTemplate":"Redesign the supplied room following the style in the prompt. Keep the room''s walls, windows, doors and camera perspective fixed; replace only furniture, finishes, textiles and lighting. Keep a believable scale and consistent light direction, and do not add text or people.","inputContract":{"promptRequired":true,"slots":[{"key":"room","name":"房间图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"保留户型结构的软装改造效果图。"}}'::jsonb,
 'official', '知影官方', true, '["室内","改造"]'::jsonb, 70, 430, 'active', null),

('cat_wb_turnaround', 'workbench_tool', '三视图出图', null,
 '{"promptTemplate":"Create a three-view turnaround (front, side, back) of the subject in the supplied image on a plain light background. Keep proportions, colors, materials and all visible details consistent across views; use the same scale and eye level, with no perspective distortion and no text.","inputContract":{"promptRequired":false,"slots":[{"key":"subject","name":"主体图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"角色或产品的正/侧/背三视图，细节一致。"}}'::jsonb,
 'official', '知影官方', true, '["三视图","设定"]'::jsonb, 80, 400, 'active', null),

('cat_wb_emoji', 'workbench_tool', '表情九宫格', null,
 '{"promptTemplate":"Create a 3x3 grid of the same person''s face with nine distinct everyday expressions. Keep identity, hairstyle, skin tone and clothing consistent in every cell; use the same framing, light and plain background, with even spacing and no captions or borders.","inputContract":{"promptRequired":false,"slots":[{"key":"face","name":"人脸图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"九种表情的同一人物网格，适合聊天表情包。"}}'::jsonb,
 'official', '知影官方', true, '["表情","人像"]'::jsonb, 90, 360, 'active', null),

('cat_wb_dish', 'workbench_tool', '菜品美化', null,
 '{"promptTemplate":"Improve the supplied dish photo for menu use: keep the actual ingredients and portion unchanged, clean the plate and table, add natural steam and fresh highlights, and use warm side light. Do not add ingredients that are not in the source and do not insert text or prices.","inputContract":{"promptRequired":false,"slots":[{"key":"dish","name":"菜品图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"适合菜单/外卖平台的菜品图，食材与份量不变。"}}'::jsonb,
 'official', '知影官方', true, '["餐饮","商品"]'::jsonb, 100, 320, 'active', null),

('cat_wb_flatlay', 'workbench_tool', '平铺转上身', null,
 '{"promptTemplate":"Show the garment from the flat-lay reference worn by a model matching the prompt. Keep the garment''s cut, color, pattern, buttons, seams and label placement faithful; let the fabric drape naturally on the body with realistic folds and shadows. Do not change the design or add accessories.","inputContract":{"promptRequired":true,"slots":[{"key":"garment","name":"服装平铺图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"服装平铺图转为模特上身图，版型与图案不变。"}}'::jsonb,
 'official', '知影官方', true, '["服装","电商"]'::jsonb, 110, 280, 'active', null),

('cat_wb_multiview', 'workbench_tool', '商品多角度', null,
 '{"promptTemplate":"Generate four consistent angles of the supplied product (front, three-quarter, side, top) on the same neutral background. Keep shape, color, material, seams, logo and label text identical across angles; use the same lighting and scale, with no extra props or text.","inputContract":{"promptRequired":false,"slots":[{"key":"product","name":"产品图","mediaTypes":["image"],"minCount":1,"maxCount":1,"required":true}]},"resultExample":{"description":"同一产品的四角度展示图，可用于详情页。"}}'::jsonb,
 'official', '知影官方', true, '["多角度","电商"]'::jsonb, 120, 240, 'active', null)
on conflict (id) do nothing;
