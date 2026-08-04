package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Backfills credit accounts for users who registered before the billing system existed.
 * On every startup, scans for active users without a credit account and provisions one
 * with the free plan. This is safe: provision only creates what's missing.
 */
@Component
public class BillingProvisioner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(BillingProvisioner.class);

    private final UserRepository users;
    private final CreditAccountRepository accounts;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;

    public BillingProvisioner(UserRepository users, CreditAccountRepository accounts,
                              CreditCaseImpl creditService, SubscriptionCaseImpl subscriptionService) {
        this.users = users;
        this.accounts = accounts;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
    }

    @Override
    public void run(String... args) {
        List<String> activeUserIds = users.listActiveIds();
        int backfilled = 0;
        for (String userId : activeUserIds) {
            if (accounts.findById(userId) == null) {
                creditService.onboardNewUser(userId, subscriptionService);
                backfilled++;
            }
        }
        if (backfilled > 0) {
            log.info("billing provisioner: onboarded {} user(s) with free plan + credits", backfilled);
        }
    }
}
