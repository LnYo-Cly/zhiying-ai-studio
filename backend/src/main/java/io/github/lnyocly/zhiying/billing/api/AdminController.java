package io.github.lnyocly.zhiying.billing.api;

import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.application.ProviderService;
import io.github.lnyocly.zhiying.billing.application.SubscriptionService;
import io.github.lnyocly.zhiying.billing.persistence.PlanRow;
import io.github.lnyocly.zhiying.billing.persistence.ProviderRow;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Internal admin console API. Only staff/admin roles can reach this (enforced by
 * {@code SaTokenSecurityConfig}). Never exposed to ordinary users.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final ProviderService providerService;
    private final SubscriptionService subscriptionService;
    private final CreditService creditService;

    public AdminController(ProviderService providerService,
                           SubscriptionService subscriptionService,
                           CreditService creditService) {
        this.providerService = providerService;
        this.subscriptionService = subscriptionService;
        this.creditService = creditService;
    }

    // ---- providers ----

    @GetMapping("/providers")
    public List<ProviderRow> listProviders() {
        return providerService.listAll();
    }

    @PostMapping("/providers")
    public Map<String, Object> saveProvider(@RequestBody Map<String, Object> body) {
        providerService.save(
                (String) body.get("id"),
                (String) body.get("displayName"),
                (String) body.get("baseUrl"),
                (String) body.get("apiKey"),
                body.get("enabled") == null || Boolean.TRUE.equals(body.get("enabled")),
                body.get("sortOrder") == null ? 0 : ((Number) body.get("sortOrder")).intValue()
        );
        return Map.of("ok", true);
    }

    @DeleteMapping("/providers/{id}")
    public Map<String, Object> deleteProvider(@PathVariable String id) {
        return Map.of("ok", providerService.delete(id));
    }

    // ---- plans ----

    @GetMapping("/plans")
    public List<PlanRow> listPlans() {
        return subscriptionService.listAllPlans();
    }

    @PostMapping("/plans")
    public Map<String, Object> savePlan(@RequestBody PlanRow plan) {
        subscriptionService.savePlan(plan);
        return Map.of("ok", true);
    }

    // ---- credits ----

    @GetMapping("/users/{userId}/credits")
    public Map<String, Object> userCredits(@PathVariable String userId) {
        return Map.of(
                "userId", userId,
                "balance", creditService.balance(userId),
                "plan", subscriptionService.userPlan(userId).getName()
        );
    }

    @PostMapping("/users/{userId}/credits/grant")
    public Map<String, Object> grantCredits(@PathVariable String userId,
                                             @RequestBody Map<String, Object> body) {
        int amount = ((Number) body.getOrDefault("amount", 0)).intValue();
        String note = (String) body.getOrDefault("note", "admin_grant");
        creditService.grant(userId, amount, note);
        return Map.of("ok", true, "balance", creditService.balance(userId));
    }

    @PostMapping("/users/{userId}/subscription")
    public Map<String, Object> assignSubscription(@PathVariable String userId,
                                                   @RequestBody Map<String, String> body) {
        subscriptionService.assignPlan(userId, body.get("planId"));
        // Grant monthly credits on assignment
        PlanRow plan = subscriptionService.findPlan(body.get("planId"));
        if (plan != null && plan.getCreditsMonthly() > 0) {
            creditService.grantMonthly(userId, plan.getCreditsMonthly(), plan.getId());
        }
        return Map.of("ok", true);
    }
}
