package io.github.lnyocly.zhiying.billing.api;

import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.application.SubscriptionService;
import io.github.lnyocly.zhiying.billing.persistence.LedgerRow;
import io.github.lnyocly.zhiying.billing.persistence.PlanRow;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** User-facing billing endpoints: balance, history, available plans. */
@RestController
@RequestMapping("/api/v1/billing")
public class BillingController {

    private final CurrentUserService currentUserService;
    private final CreditService creditService;
    private final SubscriptionService subscriptionService;

    public BillingController(CurrentUserService currentUserService,
                             CreditService creditService,
                             SubscriptionService subscriptionService) {
        this.currentUserService = currentUserService;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
    }

    @GetMapping("/balance")
    public Map<String, Object> balance() {
        String userId = currentUserService.userId();
        return Map.of(
                "balance", creditService.balance(userId),
                "plan", subscriptionService.userPlan(userId).getName()
        );
    }

    @GetMapping("/history")
    public List<LedgerRow> history(@RequestParam(defaultValue = "50") int limit) {
        return creditService.history(currentUserService.userId(), Math.min(limit, 200));
    }

    @GetMapping("/plans")
    public List<PlanRow> plans() {
        return subscriptionService.listEnabledPlans();
    }
}
