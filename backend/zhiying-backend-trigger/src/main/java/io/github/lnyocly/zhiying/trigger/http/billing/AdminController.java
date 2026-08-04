package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.cases.billing.ICreditCase;
import io.github.lnyocly.zhiying.cases.billing.IProviderCase;
import io.github.lnyocly.zhiying.cases.billing.ISubscriptionCase;
import io.github.lnyocly.zhiying.api.billing.dto.AssignSubscriptionRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.GrantCreditsRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SavePlanRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveProviderRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserCreditsResponseDTO;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Internal admin console API. Only staff/admin roles can reach this (enforced by
 * {@code SaTokenSecurityConfig}). Never exposed to ordinary users.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final IProviderCase providerService;
    private final ISubscriptionCase subscriptionService;
    private final ICreditCase creditService;

    public AdminController(IProviderCase providerService,
                           ISubscriptionCase subscriptionService,
                           ICreditCase creditService) {
        this.providerService = providerService;
        this.subscriptionService = subscriptionService;
        this.creditService = creditService;
    }

    // ---- providers ----

    @GetMapping("/providers")
    public List<ProviderResponseDTO> listProviders() {
        return providerService.listAllResponses();
    }

    @PostMapping("/providers")
    public Map<String, Object> saveProvider(@RequestBody SaveProviderRequestDTO request) {
        providerService.save(
                request.id(),
                request.displayName(),
                request.baseUrl(),
                request.apiKey(),
                request.enabled() == null || request.enabled(),
                request.sortOrder() == null ? 0 : request.sortOrder()
        );
        return Map.of("ok", true);
    }

    @DeleteMapping("/providers/{id}")
    public Map<String, Object> deleteProvider(@PathVariable String id) {
        return Map.of("ok", providerService.delete(id));
    }

    // ---- plans ----

    @GetMapping("/plans")
    public List<PlanResponseDTO> listPlans() {
        return subscriptionService.listAllPlanResponses();
    }

    @PostMapping("/plans")
    public Map<String, Object> savePlan(@RequestBody SavePlanRequestDTO request) {
        subscriptionService.savePlan(request);
        return Map.of("ok", true);
    }

    // ---- credits ----

    @GetMapping("/users/{userId}/credits")
    public UserCreditsResponseDTO userCredits(@PathVariable String userId) {
        PlanResponseDTO plan = subscriptionService.userPlanResponse(userId);
        return new UserCreditsResponseDTO(userId, creditService.balance(userId), plan == null ? null : plan.name());
    }

    @PostMapping("/users/{userId}/credits/grant")
    public Map<String, Object> grantCredits(@PathVariable String userId,
                                             @RequestBody GrantCreditsRequestDTO request) {
        int amount = request.amount() == null ? 0 : request.amount();
        String note = request.note() == null ? "admin_grant" : request.note();
        creditService.grant(userId, amount, note);
        return Map.of("ok", true, "balance", creditService.balance(userId));
    }

    @PostMapping("/users/{userId}/subscription")
    public Map<String, Object> assignSubscription(@PathVariable String userId,
                                                   @RequestBody AssignSubscriptionRequestDTO request) {
        subscriptionService.assignPlan(userId, request.planId());
        // Grant monthly credits on assignment
        PlanResponseDTO plan = subscriptionService.findPlanResponse(request.planId());
        if (plan != null && plan.creditsMonthly() > 0) {
            creditService.grantMonthly(userId, plan.creditsMonthly(), plan.id());
        }
        return Map.of("ok", true);
    }
}
