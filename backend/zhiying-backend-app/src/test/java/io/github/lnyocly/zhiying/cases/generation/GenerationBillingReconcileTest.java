package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Y7-PR0 冻结对账：行内结算/退款失败只告警，任务已终态但预留停在 frozen。
 * 对账扫描按 task 终态重放幂等资金动作，把冻结收干净；宽限期内或未终态的记录不碰。
 */
class GenerationBillingReconcileTest {

    private static final String USER = "user-1";
    private static final long GRACE_MS = 600_000L;
    private static final int BATCH_SIZE = 100;

    private final FakeAccounts accounts = new FakeAccounts(100);
    private final FakeLedger ledger = new FakeLedger();
    private final FakeReservations reservations = new FakeReservations();
    private final CreditCaseImpl credits = new CreditCaseImpl(accounts, ledger, reservations);
    private final GenerationBilling billing = new GenerationBilling(credits, ledger, null, null);
    private final InMemoryGenerationTaskRepository tasks = new InMemoryGenerationTaskRepository();
    private final GenerationBillingReconciler reconciler =
            new GenerationBillingReconciler(reservations, tasks, billing, GRACE_MS, BATCH_SIZE);

    /** settle 抛异常后 task 仍终态；下一轮对账把 frozen 预留结算，重复扫描不重复记账。 */
    @Test
    void settleFailureKeepsTaskTerminalAndNextSweepSettlesOnce() {
        GenerationTask terminal = task("task_settle", GenerationTaskStatus.SUCCEEDED,
                Instant.now().minusSeconds(1200));
        freezeThenBackdate(terminal);

        accounts.settleFailures = 1;
        billing.settleForTerminal(terminal); // 行内结算：异常不得穿出到调用方

        assertEquals(GenerationTaskStatus.SUCCEEDED, tasks.findById("task_settle").orElseThrow().status());
        assertEquals("frozen", reservations.status("task_settle"));
        assertEquals(0, ledger.countByRef("gen_settle", "task_settle"));

        assertEquals(1, reconciler.reconcile(), "the frozen reservation is settled by the sweep");
        assertEquals("settled", reservations.status("task_settle"));
        assertEquals(1, ledger.countByRef("gen_settle", "task_settle"));
        assertEquals(99, accounts.balance);
        assertEquals(0, accounts.frozen);

        assertEquals(0, reconciler.reconcile(), "an already settled reservation is not reconciled twice");
        assertEquals(1, ledger.countByRef("gen_settle", "task_settle"));
        assertEquals(2, accounts.settleCalls, "one failed inline attempt + one successful sweep");
        assertEquals(99, accounts.balance);
    }

    /** refund 抛异常后同一兜底路径把 frozen 预留退回，重复扫描不重复退款。 */
    @Test
    void refundFailureKeepsTaskTerminalAndNextSweepRefundsOnce() {
        GenerationTask terminal = task("task_refund", GenerationTaskStatus.FAILED,
                Instant.now().minusSeconds(1200));
        freezeThenBackdate(terminal);

        accounts.refundFailures = 1;
        billing.settleForTerminal(terminal);

        assertEquals(GenerationTaskStatus.FAILED, tasks.findById("task_refund").orElseThrow().status());
        assertEquals("frozen", reservations.status("task_refund"));
        assertEquals(0, ledger.countByRef("gen_refund", "task_refund"));

        assertEquals(1, reconciler.reconcile());
        assertEquals("refunded", reservations.status("task_refund"));
        assertEquals(1, ledger.countByRef("gen_refund", "task_refund"));
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.frozen);

        assertEquals(0, reconciler.reconcile());
        assertEquals(2, accounts.refundCalls);
        assertEquals(1, ledger.countByRef("gen_refund", "task_refund"));
    }

    /** 终态未超宽限期：冻结记录还留给行内路径/下一轮，不提前动。 */
    @Test
    void freshTerminalTaskIsNotReconciled() {
        GenerationTask terminal = task("task_young", GenerationTaskStatus.SUCCEEDED,
                Instant.now().minusSeconds(60));
        freezeThenBackdate(terminal);

        assertEquals(0, reconciler.reconcile());
        assertEquals("frozen", reservations.status("task_young"));
        assertEquals(0, ledger.countByRef("gen_settle", "task_young"));
        assertEquals(0, accounts.settleCalls);
    }

    /** 未终态任务：即使冻结很久也不该结算/退款。 */
    @Test
    void nonTerminalTaskIsNotReconciled() {
        GenerationTask running = task("task_running", GenerationTaskStatus.RUNNING, null);
        freezeThenBackdate(running);

        assertEquals(0, reconciler.reconcile());
        assertEquals("frozen", reservations.status("task_running"));
        assertEquals(0, accounts.settleCalls + accounts.refundCalls);
        assertEquals(0, ledger.countByRef("gen_settle", "task_running"));
        assertEquals(0, ledger.countByRef("gen_refund", "task_running"));
    }

    /** 冻结（金额 1）→ 让预留看起来放了一小时 → 落一条终态 task。 */
    private void freezeThenBackdate(GenerationTask terminal) {
        billing.freezeForNewTask(task(terminal.taskId(), GenerationTaskStatus.QUEUED, null));
        reservations.backdate(terminal.taskId(), Instant.now().minusSeconds(3600));
        tasks.save(terminal);
    }

    private static GenerationTask task(String taskId, GenerationTaskStatus status, Instant completedAt) {
        Instant created = Instant.now().minusSeconds(3600);
        return new GenerationTask(taskId, "project_1", "shot_1", "agnes-video-2.5-flash", 1,
                "idem-" + taskId, "fp-" + taskId, null, "{}", USER, status, null, List.of(), null,
                created, Instant.now(), completedAt, 0, null);
    }

    private static final class FakeLedger implements CreditLedgerRepository {
        private final List<LedgerEntryEntity> entries = new ArrayList<>();

        public int insert(LedgerEntryEntity entry) {
            entries.add(entry);
            return 1;
        }

        public List<LedgerEntryEntity> listByUser(String userId, int limit) {
            return List.of();
        }

        public int countByRef(String refType, String refId) {
            return (int) entries.stream()
                    .filter(e -> refType.equals(e.getRefType()) && refId.equals(e.getRefId())).count();
        }

        public LedgerEntryEntity findByRef(String type, String refType, String refId) {
            return entries.stream()
                    .filter(e -> type.equals(e.getType()) && refType.equals(e.getRefType())
                            && refId.equals(e.getRefId()))
                    .findFirst().orElse(null);
        }
    }

    private static final class FakeAccounts implements CreditAccountRepository {
        int balance;
        int frozen;
        int settleCalls;
        int refundCalls;
        int settleFailures;
        int refundFailures;

        FakeAccounts(int balance) {
            this.balance = balance;
        }

        public CreditAccountEntity findById(String userId) {
            CreditAccountEntity account = new CreditAccountEntity();
            account.setUserId(userId);
            account.setBalance(balance);
            account.setFrozen(frozen);
            return account;
        }

        public int upsert(String userId, int value, int held, Instant now) {
            balance = value;
            frozen = held;
            return 1;
        }

        public int freeze(String userId, int amount, Instant now) {
            if (balance < amount) return 0;
            balance -= amount;
            frozen += amount;
            return 1;
        }

        public int settle(String userId, int amount, Instant now) {
            settleCalls++;
            if (settleFailures > 0) {
                settleFailures--;
                throw new IllegalStateException("settle unavailable");
            }
            frozen -= amount;
            return 1;
        }

        public int refund(String userId, int amount, Instant now) {
            refundCalls++;
            if (refundFailures > 0) {
                refundFailures--;
                throw new IllegalStateException("refund unavailable");
            }
            frozen -= amount;
            balance += amount;
            return 1;
        }

        public int deduct(String userId, int amount, Instant now) {
            if (balance < amount) return 0;
            balance -= amount;
            return 1;
        }

        public int grant(String userId, int amount, Instant now) {
            balance += amount;
            return 1;
        }

        public List<CreditAccountEntity> listAll() {
            return List.of(findById(USER));
        }
    }

    private static final class FakeReservations implements CreditReservationRepository {
        private final Map<String, Reservation> rows = new LinkedHashMap<>();

        public Optional<Reservation> find(String userId, String freezeRefType, String refId) {
            return Optional.ofNullable(rows.get(key(userId, freezeRefType, refId)));
        }

        public int insert(Reservation reservation) {
            return rows.putIfAbsent(key(reservation.userId(), reservation.freezeRefType(),
                    reservation.refId()), reservation) == null ? 1 : 0;
        }

        public int markSettled(String userId, String freezeRefType, String refId, Instant now) {
            return mark(userId, freezeRefType, refId, "settled", now);
        }

        public int markRefunded(String userId, String freezeRefType, String refId, Instant now) {
            return mark(userId, freezeRefType, refId, "refunded", now);
        }

        public List<String> listFrozenRefs(String freezeRefType, Instant createdBefore, int limit) {
            return rows.values().stream()
                    .filter(row -> freezeRefType.equals(row.freezeRefType())
                            && "frozen".equals(row.status())
                            && row.createdAt().isBefore(createdBefore))
                    .sorted((a, b) -> a.createdAt().compareTo(b.createdAt()))
                    .limit(Math.max(0, limit))
                    .map(Reservation::refId)
                    .toList();
        }

        String status(String refId) {
            Reservation row = rows.get(key(USER, "gen_freeze", refId));
            return row == null ? null : row.status();
        }

        void backdate(String refId, Instant at) {
            String key = key(USER, "gen_freeze", refId);
            Reservation row = rows.get(key);
            rows.put(key, new Reservation(row.reservationId(), row.userId(), row.freezeRefType(),
                    row.refId(), row.amount(), row.status(), at, at));
        }

        private int mark(String userId, String freezeRefType, String refId, String status, Instant now) {
            String key = key(userId, freezeRefType, refId);
            Reservation current = rows.get(key);
            if (current == null || !"frozen".equals(current.status())) return 0;
            rows.put(key, new Reservation(current.reservationId(), current.userId(), current.freezeRefType(),
                    current.refId(), current.amount(), status, current.createdAt(), now));
            return 1;
        }

        private static String key(String userId, String freezeRefType, String refId) {
            return userId + "\u0000" + freezeRefType + "\u0000" + refId;
        }
    }
}
