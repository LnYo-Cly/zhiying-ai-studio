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
        public int deduct(String userId, int amount, Instant now) { return 1; }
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
