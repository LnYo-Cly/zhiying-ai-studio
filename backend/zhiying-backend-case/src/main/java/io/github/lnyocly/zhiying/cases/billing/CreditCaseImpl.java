package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.LedgerEntryResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class CreditCaseImpl implements ICreditCase {
    private final CreditAccountRepository accounts;
    private final CreditLedgerRepository ledger;

    public CreditCaseImpl(CreditAccountRepository accounts, CreditLedgerRepository ledger) {
        this.accounts = accounts;
        this.ledger = ledger;
    }

    public int balance(String userId) {
        CreditAccountEntity account = accounts.findById(userId);
        return account == null ? 0 : account.getBalance();
    }

    public List<LedgerEntryEntity> history(String userId, int limit) {
        return ledger.listByUser(userId, limit);
    }

    public List<LedgerEntryResponseDTO> historyResponses(String userId, int limit) {
        return history(userId, limit).stream().map(entry -> new LedgerEntryResponseDTO(
                entry.getId(),
                entry.getUserId(),
                entry.getType(),
                entry.getAmount(),
                entry.getBalanceAfter(),
                entry.getRefType(),
                entry.getRefId(),
                entry.getNote(),
                entry.getCreatedAt())).toList();
    }

    @Transactional
    public void onboardNewUser(String userId, ISubscriptionCase subscriptionService) {
        ensureAccount(userId);
        subscriptionService.assignPlan(userId, "free");
        var freePlan = subscriptionService.findPlan("free");
        if (freePlan != null && freePlan.getCreditsMonthly() > 0) {
            grantMonthly(userId, freePlan.getCreditsMonthly(), "free");
        }
    }

    @Transactional
    public void provision(String userId) {
        ensureAccount(userId);
    }

    @Transactional
    public int freeze(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return 0;
        ensureAccount(userId);
        if (accounts.freeze(userId, amount, Instant.now()) == 0) {
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "需要 " + amount + " 积分，余额 " + balance(userId), false);
        }
        appendLedger(userId, "freeze", -amount, refType, refId, "冻结生成费用");
        return amount;
    }

    @Transactional
    public boolean tryFreeze(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return true;
        ensureAccount(userId);
        if (accounts.freeze(userId, amount, Instant.now()) == 0) return false;
        appendLedger(userId, "freeze", -amount, refType, refId, "冻结生成费用");
        return true;
    }

    @Transactional
    public void settle(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        accounts.settle(userId, amount, Instant.now());
        appendLedger(userId, "settle", 0, refType, refId, "生成完成，扣除冻结");
    }

    @Transactional
    public void refund(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        accounts.refund(userId, amount, Instant.now());
        appendLedger(userId, "refund", 0, refType, refId, "生成失败，退还冻结");
    }

    @Transactional
    public boolean deduct(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return true;
        ensureAccount(userId);
        if (accounts.deduct(userId, amount, Instant.now()) == 0) return false;
        appendLedger(userId, "deduct", -amount, refType, refId, "即时扣除");
        return true;
    }

    @Transactional
    public void grant(String userId, int amount, String note) {
        if (amount <= 0) return;
        ensureAccount(userId);
        accounts.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, "admin_grant", UUID.randomUUID().toString(), note);
    }

    @Transactional
    public void grantMonthly(String userId, int amount, String planId) {
        if (amount <= 0) return;
        ensureAccount(userId);
        accounts.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, "subscription_" + planId,
                Instant.now().toString(), "订阅 " + planId + " 月度积分");
    }

    private void ensureAccount(String userId) {
        if (accounts.findById(userId) == null) {
            accounts.upsert(userId, 0, 0, Instant.now());
        }
    }

    private void appendLedger(String userId, String type, int amount,
                               String refType, String refId, String note) {
        if (refType != null && refId != null && ledger.countByRef(refType, refId) > 0) return;
        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setId("led_" + UUID.randomUUID().toString().replace("-", ""));
        entry.setUserId(userId);
        entry.setType(type);
        entry.setAmount(amount);
        entry.setBalanceAfter(balance(userId));
        entry.setRefType(refType);
        entry.setRefId(refId);
        entry.setNote(note);
        entry.setCreatedAt(Instant.now());
        ledger.insert(entry);
    }
}
