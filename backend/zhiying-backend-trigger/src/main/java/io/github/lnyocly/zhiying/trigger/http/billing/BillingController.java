package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.api.billing.dto.BillingSummaryResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.LedgerEntryResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.ICreditCase;
import io.github.lnyocly.zhiying.cases.billing.ISubscriptionCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** User-facing billing endpoints: balance, history, available plans. */
@RestController
@RequestMapping("/api/v1/billing")
public class BillingController {

    private final IIdentityCase identityCase;
    private final ICreditCase creditService;
    private final ISubscriptionCase subscriptionService;

    public BillingController(IIdentityCase identityCase,
                             ICreditCase creditService,
                             ISubscriptionCase subscriptionService) {
        this.identityCase = identityCase;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
    }

    @GetMapping("/balance")
    public BillingSummaryResponseDTO balance() {
        String userId = identityCase.currentUserId();
        return new BillingSummaryResponseDTO(
                creditService.balance(userId),
                subscriptionService.userPlanResponse(userId).name());
    }

    @GetMapping("/history")
    public List<LedgerEntryResponseDTO> history(@RequestParam(defaultValue = "50") int limit) {
        return creditService.historyResponses(identityCase.currentUserId(), Math.min(limit, 200));
    }

    @GetMapping("/plans")
    public List<PlanResponseDTO> plans() {
        return subscriptionService.listEnabledPlanResponses();
    }
}
