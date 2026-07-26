package io.github.lnyocly.zhiying.billing.application;

import io.github.lnyocly.zhiying.billing.persistence.CreditAccountMapper;
import io.github.lnyocly.zhiying.billing.persistence.CreditAccountRow;
import io.github.lnyocly.zhiying.identity.persistence.UserMapper;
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

    private final UserMapper userMapper;
    private final CreditAccountMapper accountMapper;
    private final CreditService creditService;
    private final SubscriptionService subscriptionService;

    public BillingProvisioner(UserMapper userMapper, CreditAccountMapper accountMapper,
                              CreditService creditService, SubscriptionService subscriptionService) {
        this.userMapper = userMapper;
        this.accountMapper = accountMapper;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
    }

    @Override
    public void run(String... args) {
        List<String> activeUserIds = userMapper.listActiveIds();
        int backfilled = 0;
        for (String userId : activeUserIds) {
            if (accountMapper.findById(userId) == null) {
                creditService.onboardNewUser(userId, subscriptionService);
                backfilled++;
            }
        }
        if (backfilled > 0) {
            log.info("billing provisioner: onboarded {} user(s) with free plan + credits", backfilled);
        }
    }
}
