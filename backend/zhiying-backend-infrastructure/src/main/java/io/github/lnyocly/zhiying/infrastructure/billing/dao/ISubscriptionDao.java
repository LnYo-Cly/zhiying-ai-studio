package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.PlanPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.SubscriptionPO;
import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

@Mapper
public interface ISubscriptionDao {

    // ---- plans ----

    @Select("select id, name, price_cents as \"priceCents\", credits_monthly as \"creditsMonthly\", " +
            "model_tier as \"modelTier\", max_concurrent_gen as \"maxConcurrentGen\", " +
            "enabled, sort_order as \"sortOrder\", entitlements::text as \"entitlementsJson\" " +
            "from billing_subscription_plan where enabled = true order by sort_order")
    List<PlanPO> listEnabledPlans();

    @Select("select id, name, price_cents as \"priceCents\", credits_monthly as \"creditsMonthly\", " +
            "model_tier as \"modelTier\", max_concurrent_gen as \"maxConcurrentGen\", " +
            "enabled, sort_order as \"sortOrder\", entitlements::text as \"entitlementsJson\" " +
            "from billing_subscription_plan order by sort_order")
    List<PlanPO> listAllPlans();

    @Select("select id, name, price_cents as \"priceCents\", credits_monthly as \"creditsMonthly\", " +
            "model_tier as \"modelTier\", max_concurrent_gen as \"maxConcurrentGen\", " +
            "enabled, sort_order as \"sortOrder\", entitlements::text as \"entitlementsJson\" " +
            "from billing_subscription_plan where id = #{id}")
    PlanPO findPlanById(@Param("id") String id);

    @Insert("insert into billing_subscription_plan (id, name, price_cents, credits_monthly, model_tier, " +
            "max_concurrent_gen, enabled, sort_order, entitlements, created_at, updated_at) " +
            "values (#{id}, #{name}, #{priceCents}, #{creditsMonthly}, #{modelTier}, " +
            "#{maxConcurrentGen}, #{enabled}, #{sortOrder}, #{entitlementsJson}::jsonb, #{now}, #{now}) " +
            "on conflict (id) do update set name = excluded.name, price_cents = excluded.price_cents, " +
            "credits_monthly = excluded.credits_monthly, model_tier = excluded.model_tier, " +
            "max_concurrent_gen = excluded.max_concurrent_gen, enabled = excluded.enabled, " +
            "sort_order = excluded.sort_order, entitlements = excluded.entitlements, " +
            "updated_at = excluded.updated_at")
    int upsertPlan(@Param("id") String id, @Param("name") String name, @Param("priceCents") int priceCents,
                   @Param("creditsMonthly") int creditsMonthly, @Param("modelTier") String modelTier,
                   @Param("maxConcurrentGen") int maxConcurrentGen, @Param("enabled") boolean enabled,
                   @Param("sortOrder") int sortOrder, @Param("entitlementsJson") String entitlementsJson,
                   @Param("now") Instant now);

    // ---- user subscriptions ----

    @Select("select user_id as \"userId\", plan_id as \"planId\", status, started_at as \"startedAt\", " +
            "expires_at as \"expiresAt\" from billing_user_subscription where user_id = #{userId}")
    SubscriptionPO findUserSubscription(@Param("userId") String userId);

    @Insert("insert into billing_user_subscription (user_id, plan_id, status, started_at, expires_at, created_at, updated_at) " +
            "values (#{userId}, #{planId}, 'active', #{now}, #{expiresAt}, #{now}, #{now}) " +
            "on conflict (user_id) do update set plan_id = excluded.plan_id, status = 'active', " +
            "started_at = excluded.started_at, expires_at = excluded.expires_at, " +
            "updated_at = excluded.updated_at")
    int upsertSubscription(@Param("userId") String userId, @Param("planId") String planId,
                           @Param("expiresAt") Instant expiresAt, @Param("now") Instant now);
}
