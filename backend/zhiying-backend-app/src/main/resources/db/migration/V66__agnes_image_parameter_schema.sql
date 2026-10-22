-- V66: 图片参数合同 v1（composer-generation-v1 §2.1）首个落地模型 agnes-image-2.5-flash。
--   composerCapabilities 存在时整体替代 Composer 默认能力，所以这里连同默认的操作/槽位一起声明；
--   parameterSchema.image 是前端参数弹层与提交校验共用的唯一来源。
--   V50 的 sizeTiers / ratios 没有任何读者，由 parameterSchema 取代后删除。

update ai_model_catalog
set metadata_json = (metadata_json - 'sizeTiers' - 'ratios') || jsonb_build_object(
        'composerCapabilities', jsonb_build_object(
            'supportedOperations', jsonb_build_array('generate'),
            'supportedReferenceSlots', jsonb_build_array('text', 'reference', 'style'),
            'maxPromptCharacters', 20000,
            'parameterSchema', jsonb_build_object('image', jsonb_build_object(
                'ratio', jsonb_build_object('enum', jsonb_build_array(
                    'Auto', '1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9')),
                'resolution', jsonb_build_object('enum', jsonb_build_array('1k', '2k', '3k', '4k')),
                'count', jsonb_build_object('type', 'integer', 'min', 1, 'max', 4)))))
where id = 'agnes-image-2.5-flash';
