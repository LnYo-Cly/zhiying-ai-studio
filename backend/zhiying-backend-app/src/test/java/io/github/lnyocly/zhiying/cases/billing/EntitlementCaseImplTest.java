package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * entitlements-v1：按生效套餐 jsonb 解析旗标——缺键=false、未知键透传、
 * plan 缺失/entitlements 为空时全键 false；拒绝统一 ApiProblem(403, entitlement_denied)。
 */
class EntitlementCaseImplTest {

    private final ISubscriptionCase subscriptions = mock(ISubscriptionCase.class);
    private final EntitlementCaseImpl impl = new EntitlementCaseImpl(subscriptions, () -> "usr_1");

    private static PlanEntity plan(Map<String, Boolean> entitlements) {
        PlanEntity plan = new PlanEntity();
        plan.setId("free");
        plan.setEntitlements(entitlements);
        return plan;
    }

    @Test
    void resolveFillsKnownFlagsAndPassesThroughUnknownKeys() {
        when(subscriptions.userPlan("usr_1")).thenReturn(plan(Map.of(
                "byok_enabled", true,
                "future_flag", true)));

        Map<String, Boolean> flags = impl.resolveEntitlements("usr_1");
        assertTrue(flags.get("byok_enabled"));
        assertFalse(flags.get("transcription_enabled"));
        assertFalse(flags.get("director_box_enabled"));
        assertTrue(flags.get("future_flag"));
    }

    @Test
    void nullOrMissingMappingResolvesAllDenied() {
        when(subscriptions.userPlan("usr_1")).thenReturn(plan(null));
        assertFalse(impl.resolveEntitlements("usr_1").get("byok_enabled"));

        when(subscriptions.userPlan("usr_1")).thenReturn(null);
        assertFalse(impl.resolveEntitlements("usr_1").get("byok_enabled"));
    }

    @Test
    void requireEntitlementDeniesWithUnifiedCode() {
        when(subscriptions.userPlan("usr_1")).thenReturn(plan(Map.of("transcription_enabled", false)));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> impl.requireEntitlement("usr_1", EntitlementFlag.TRANSCRIPTION_ENABLED));
        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals(IEntitlementCase.ENTITLEMENT_DENIED, problem.code());
    }

    @Test
    void requireEntitlementPassesWhenFlagTrue() {
        when(subscriptions.userPlan("usr_1")).thenReturn(plan(Map.of(
                "byok_enabled", true,
                "transcription_enabled", true,
                "director_box_enabled", true)));

        impl.requireEntitlement("usr_1", EntitlementFlag.BYOK_ENABLED);
        impl.requireEntitlement("usr_1", EntitlementFlag.DIRECTOR_BOX_ENABLED);
    }

    @Test
    void currentUserResolutionUsesSessionUserId() {
        when(subscriptions.userPlan("usr_1")).thenReturn(plan(Map.of("byok_enabled", true)));

        assertTrue(impl.resolveEntitlements().entitlements().get("byok_enabled"));
    }
}
