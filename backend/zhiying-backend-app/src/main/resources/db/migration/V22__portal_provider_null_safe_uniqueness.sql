do $$
begin
    if exists (
        select 1
        from ai_model_route
        group by model_id, modality, operation, provider_instance_id, coalesce(credential_id, '')
        having count(*) > 1
    ) then
        raise exception 'duplicate ai_model_route rows prevent null-safe uniqueness migration';
    end if;
    if exists (
        select 1
        from ai_model_capability
        group by model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, '')
        having count(*) > 1
    ) then
        raise exception 'duplicate ai_model_capability rows prevent null-safe uniqueness migration';
    end if;
end $$;

alter table ai_model_route
    drop constraint if exists uk_ai_model_route_target;

alter table ai_model_capability
    drop constraint if exists uk_ai_model_capability;

create unique index if not exists uk_ai_model_route_target_null_safe
    on ai_model_route (model_id, modality, operation, provider_instance_id, coalesce(credential_id, ''));

create unique index if not exists uk_ai_model_capability_target_null_safe
    on ai_model_capability (model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, ''));
