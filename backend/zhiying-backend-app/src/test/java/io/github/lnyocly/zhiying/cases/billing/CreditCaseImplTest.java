package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CreditCaseImplTest {
    @Test
    void reservationsAreIdempotentAndDoNotCrossSettle() {
        Accounts accounts = new Accounts(100);
        Ledger ledger = new Ledger();
        Reservations reservations = new Reservations();
        CreditCaseImpl service = new CreditCaseImpl(accounts, ledger, reservations);

        assertTrue(service.tryFreeze("user-1", 10, "composer_freeze", "a"));
        assertTrue(service.tryFreeze("user-1", 10, "composer_freeze", "a"));
        assertTrue(service.tryFreeze("user-1", 20, "composer_freeze", "b"));
        assertEquals(70, accounts.balance);
        assertEquals(30, accounts.frozen);
        assertEquals(2, accounts.freezeCalls);

        service.settle("user-1", 10, "composer_settle", "a");
        assertEquals(20, accounts.frozen);
        assertThrows(ApiProblem.class, () -> service.settle("user-1", 20, "composer_settle", "a"));

        service.refund("user-1", 20, "composer_refund", "b");
        service.refund("user-1", 20, "composer_refund", "b");
        assertEquals(90, accounts.balance);
        assertEquals(0, accounts.frozen);
        assertEquals(1, accounts.refundCalls);
    }

    @Test
    void legacyFreezeReplayUsesTheHistoricalAmount() {
        Accounts accounts = new Accounts(100);
        Ledger ledger = new Ledger();
        Reservations reservations = new Reservations();
        ledger.seedFreeze("user-1", "composer_freeze", "legacy", 10);
        accounts.frozen = 10;
        CreditCaseImpl service = new CreditCaseImpl(accounts, ledger, reservations);

        assertThrows(ApiProblem.class, () -> service.tryFreeze("user-1", 20, "composer_freeze", "legacy"));
        assertTrue(service.tryFreeze("user-1", 10, "composer_freeze", "legacy"));
        assertEquals(100, accounts.balance);
        assertEquals(10, accounts.frozen);
        assertEquals(0, accounts.freezeCalls);
    }

    @Test
    void refundDeductRestoresCreditsAndIsIdempotent() {
        Accounts accounts = new Accounts(100);
        Ledger ledger = new Ledger();
        CreditCaseImpl service = new CreditCaseImpl(accounts, ledger, new Reservations());

        assertTrue(service.deduct("user-1", 10, "agent_turn", "run-1"));
        service.refundDeduct("user-1", 4, "agent_turn", "run-1", "部分退款");
        service.refundDeduct("user-1", 4, "agent_turn", "run-1", "重复退款");

        assertEquals(94, accounts.balance);
        assertEquals(6L, ledger.sumDeductedByRefs("agent_turn", List.of("run-1")).get("run-1"));
        assertEquals(1, ledger.refundRows());
    }

    @Test
    void refundDeductRequiresAnExistingDeductRow() {
        Accounts accounts = new Accounts(100);
        CreditCaseImpl service = new CreditCaseImpl(accounts, new Ledger(), new Reservations());

        assertThrows(ApiProblem.class,
                () -> service.refundDeduct("user-1", 4, "agent_turn", "run-missing", "退款"));
        assertEquals(100, accounts.balance);
    }

    @Test
    void refundDeductRejectsForeignOwnerExcessAmountAndMismatchedReplay() {
        Accounts accounts = new Accounts(100);
        Ledger ledger = new Ledger();
        CreditCaseImpl service = new CreditCaseImpl(accounts, ledger, new Reservations());

        assertTrue(service.deduct("user-1", 10, "agent_turn", "run-guard"));
        assertThrows(ApiProblem.class,
                () -> service.refundDeduct("user-2", 4, "agent_turn", "run-guard", "越权退款"));
        assertThrows(ApiProblem.class,
                () -> service.refundDeduct("user-1", 11, "agent_turn", "run-guard", "超额退款"));
        assertEquals(90, accounts.balance);

        service.refundDeduct("user-1", 4, "agent_turn", "run-guard", "部分退款");
        assertThrows(ApiProblem.class,
                () -> service.refundDeduct("user-1", 6, "agent_turn", "run-guard", "金额不一致重放"));
        assertEquals(94, accounts.balance);
    }

    @Test
    void grantForRefIsIdempotentByExternalReference() {
        Accounts accounts = new Accounts(100);
        Ledger ledger = new Ledger();
        CreditCaseImpl service = new CreditCaseImpl(accounts, ledger, new Reservations());

        service.grantForRef("user-1", 500, "payment_order", "pay_order_1", "支付订单 pay_order_1");
        service.grantForRef("user-1", 500, "payment_order", "pay_order_1", "重复回调");

        assertEquals(600, accounts.balance);
        assertEquals(1, ledger.countByRef("payment_order", "pay_order_1"));
    }

    private static final class Accounts implements CreditAccountRepository {
        private int balance;
        private int frozen;
        private int freezeCalls;
        private int refundCalls;

        private Accounts(int balance) { this.balance = balance; }
        public CreditAccountEntity findById(String userId) { return entity(); }
        public CreditAccountEntity findByIdForUpdate(String userId) { return entity(); }
        public int upsert(String userId, int balance, int frozen, Instant now) { this.balance = balance; this.frozen = frozen; return 1; }
        public int freeze(String userId, int amount, Instant now) { freezeCalls++; if (balance < amount) return 0; balance -= amount; frozen += amount; return 1; }
        public int settle(String userId, int amount, Instant now) { if (frozen < amount) return 0; frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { refundCalls++; if (frozen < amount) return 0; frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<CreditAccountEntity> listAll() { return List.of(entity()); }
        private CreditAccountEntity entity() { CreditAccountEntity value = new CreditAccountEntity(); value.setUserId("user-1"); value.setBalance(balance); value.setFrozen(frozen); return value; }
    }

    private static final class Ledger implements CreditLedgerRepository {
        private final Map<String, LedgerEntryEntity> values = new HashMap<>();
        private void seedFreeze(String userId, String refType, String refId, int amount) {
            LedgerEntryEntity entry = new LedgerEntryEntity();
            entry.setId("legacy-freeze");
            entry.setUserId(userId);
            entry.setType("freeze");
            entry.setAmount(-amount);
            entry.setRefType(refType);
            entry.setRefId(refId);
            entry.setCreatedAt(Instant.now());
            values.put(key("freeze", refType, refId), entry);
        }
        public int insert(LedgerEntryEntity entry) { values.putIfAbsent(key(entry.getType(), entry.getRefType(), entry.getRefId()), entry); return 1; }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return new ArrayList<>(values.values()); }
        public int countByRef(String refType, String refId) { return values.values().stream().anyMatch(v -> refType.equals(v.getRefType()) && refId.equals(v.getRefId())) ? 1 : 0; }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) { return values.get(key(type, refType, refId)); }
        public Map<String, Long> sumDeductedByRefs(String refType, List<String> refIds) {
            Map<String, Long> out = new HashMap<>();
            for (String refId : refIds) {
                long net = values.values().stream()
                        .filter(v -> refId.equals(v.getRefId()))
                        .filter(v -> ("deduct".equals(v.getType()) && refType.equals(v.getRefType()))
                                || ("refund".equals(v.getType())
                                && (refType + "_refund").equals(v.getRefType())))
                        .mapToLong(v -> -v.getAmount())
                        .sum();
                out.put(refId, Math.max(net, 0));
            }
            return out;
        }
        private int refundRows() {
            return (int) values.values().stream().filter(v -> "refund".equals(v.getType())).count();
        }
        private static String key(String type, String refType, String refId) { return type + ":" + refType + ":" + refId; }
    }

    private static final class Reservations implements CreditReservationRepository {
        private final Map<String, Reservation> values = new HashMap<>();
        public Optional<Reservation> find(String userId, String freezeRefType, String refId) { return Optional.ofNullable(values.get(key(userId, freezeRefType, refId))); }
        public int insert(Reservation reservation) { return values.putIfAbsent(key(reservation.userId(), reservation.freezeRefType(), reservation.refId()), reservation) == null ? 1 : 0; }
        public int markSettled(String userId, String freezeRefType, String refId, Instant now) { return mark(userId, freezeRefType, refId, "settled", now); }
        public int markRefunded(String userId, String freezeRefType, String refId, Instant now) { return mark(userId, freezeRefType, refId, "refunded", now); }
        public List<String> listFrozenRefs(String freezeRefType, Instant createdBefore, int limit) {
            return values.values().stream()
                    .filter(v -> freezeRefType.equals(v.freezeRefType()) && "frozen".equals(v.status())
                            && v.createdAt().isBefore(createdBefore))
                    .sorted((a, b) -> a.createdAt().compareTo(b.createdAt()))
                    .limit(Math.max(0, limit))
                    .map(Reservation::refId)
                    .toList();
        }
        private int mark(String userId, String type, String refId, String status, Instant now) {
            String key = key(userId, type, refId); Reservation value = values.get(key);
            if (value == null || !"frozen".equals(value.status())) return 0;
            values.put(key, new Reservation(value.reservationId(), value.userId(), value.freezeRefType(), value.refId(), value.amount(), status, value.createdAt(), now));
            return 1;
        }
        private static String key(String userId, String type, String refId) { return userId + ":" + type + ":" + refId; }
    }
}
