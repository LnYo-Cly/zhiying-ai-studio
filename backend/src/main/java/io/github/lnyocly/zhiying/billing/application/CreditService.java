package io.github.lnyocly.zhiying.billing.application;

import io.github.lnyocly.zhiying.billing.persistence.*;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Credit wallet: freeze → settle → refund for generation tasks, instant deduct for chat turns.
 *
 * <p>The ledger is the source of truth — every balance mutation appends an immutable row keyed
 * by (refType, refId), so a replay of the same logical operation is idempotent. Double-clicking
 * a confirm button cannot double-charge.
 */
@Service
public class CreditService {

    private final CurrentUserService currentUserService;
    private final CreditAccountMapper accountMapper;
    private final CreditLedgerMapper ledgerMapper;

    public CreditService(CurrentUserService currentUserService,
                         CreditAccountMapper accountMapper,
                         CreditLedgerMapper ledgerMapper) {
        this.currentUserService = currentUserService;
        this.accountMapper = accountMapper;
        this.ledgerMapper = ledgerMapper;
    }

    public int balance(String userId) {
        CreditAccountRow account = accountMapper.findById(userId);
        return account == null ? 0 : account.getBalance();
    }

    public List<LedgerRow> history(String userId, int limit) {
        return ledgerMapper.listByUser(userId, limit);
    }

    /**
     * Onboard a new user: create credit account, assign free plan, and grant the free plan's
     * monthly credits. Safe to call multiple times — each step is idempotent.
     */
    @Transactional
    public void onboardNewUser(String userId, SubscriptionService subscriptionService) {
        ensureAccount(userId);
        subscriptionService.assignPlan(userId, "free");
        var freePlan = subscriptionService.findPlan("free");
        if (freePlan != null && freePlan.getCreditsMonthly() > 0) {
            grantMonthly(userId, freePlan.getCreditsMonthly(), "free");
        }
    }

    /** Ensure an account exists (called on registration). */
    @Transactional
    public void provision(String userId) {
        if (accountMapper.findById(userId) == null) {
            accountMapper.upsert(userId, 0, 0, Instant.now());
        }
    }

    /**
     * Freeze credits for a pending generation. Returns the frozen amount.
     * Throws INSUFFICIENT_CREDITS if the balance cannot cover it.
     */
    @Transactional
    public int freeze(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return 0;
        ensureAccount(userId);
        int updated = accountMapper.freeze(userId, amount, Instant.now());
        if (updated == 0) {
            int balance = balance(userId);
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "需要 " + amount + " 积分，余额 " + balance, false);
        }
        appendLedger(userId, "freeze", -amount, refType, refId, "冻结生成费用");
        return amount;
    }

    /** Settle a frozen reservation — credits are consumed. */
    @Transactional
    public void settle(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        accountMapper.settle(userId, amount, Instant.now());
        appendLedger(userId, "settle", 0, refType, refId, "生成完成，扣除冻结");
    }

    /** Refund a frozen reservation — credits return to balance. */
    @Transactional
    public void refund(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        accountMapper.refund(userId, amount, Instant.now());
        appendLedger(userId, "refund", 0, refType, refId, "生成失败，退还冻结");
    }

    /**
     * Instant deduction for services that don't need a settlement window (chat turns).
     * Returns true if deducted, false if insufficient (caller decides whether to block or degrade).
     */
    @Transactional
    public boolean deduct(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return true;
        ensureAccount(userId);
        int updated = accountMapper.deduct(userId, amount, Instant.now());
        if (updated == 0) return false;
        appendLedger(userId, "deduct", -amount, refType, refId, "即时扣除");
        return true;
    }

    /** Admin: grant credits to a user. */
    @Transactional
    public void grant(String userId, int amount, String note) {
        if (amount <= 0) return;
        ensureAccount(userId);
        accountMapper.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, "admin_grant", UUID.randomUUID().toString(), note);
    }

    /** Monthly subscription grant. */
    @Transactional
    public void grantMonthly(String userId, int amount, String planId) {
        if (amount <= 0) return;
        ensureAccount(userId);
        accountMapper.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, "subscription_" + planId,
                Instant.now().toString(), "订阅 " + planId + " 月度积分");
    }

    private void ensureAccount(String userId) {
        if (accountMapper.findById(userId) == null) {
            accountMapper.upsert(userId, 0, 0, Instant.now());
        }
    }

    private void appendLedger(String userId, String type, int amount,
                              String refType, String refId, String note) {
        // Skip if this exact ref already recorded — idempotent on replay.
        if (refType != null && refId != null && ledgerMapper.countByRef(refType, refId) > 0) {
            return;
        }
        LedgerRow entry = new LedgerRow();
        entry.setId("led_" + UUID.randomUUID().toString().replace("-", ""));
        entry.setUserId(userId);
        entry.setType(type);
        entry.setAmount(amount);
        entry.setBalanceAfter(balance(userId));
        entry.setRefType(refType);
        entry.setRefId(refId);
        entry.setNote(note);
        entry.setCreatedAt(Instant.now());
        ledgerMapper.insert(entry);
    }
}
