package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.LedgerEntryResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.UUID;

@Service
public class CreditCaseImpl implements ICreditCase {
    private final CreditAccountRepository accounts;
    private final CreditLedgerRepository ledger;
    private final CreditReservationRepository reservations;

    @Autowired
    public CreditCaseImpl(CreditAccountRepository accounts, CreditLedgerRepository ledger,
                          CreditReservationRepository reservations) {
        this.accounts = accounts;
        this.ledger = ledger;
        this.reservations = reservations;
    }

    /** Compatibility constructor for small in-memory hosts and legacy tests. */
    public CreditCaseImpl(CreditAccountRepository accounts, CreditLedgerRepository ledger) {
        this(accounts, ledger, new InMemoryCreditReservationRepository());
    }

    public int balance(String userId) {
        CreditAccountEntity account = accounts.findById(userId);
        return account == null ? 0 : account.getBalance();
    }

    public List<LedgerEntryEntity> history(String userId, int limit) {
        return ledger.listByUser(userId, limit);
    }

    /** ref_id（agent_turn=run id）-> 已扣积分；无扣费记录的 run 不出现在结果里。 */
    public Map<String, Long> deductedByRefs(String refType, List<String> refIds) {
        return ledger.sumDeductedByRefs(refType, refIds);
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
        if (!tryFreeze(userId, amount, refType, refId)) {
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "需要 " + amount + " 积分，余额 " + balance(userId), false);
        }
        return amount;
    }

    @Transactional
    public boolean tryFreeze(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return true;
        ensureAccount(userId);
        String freezeRefType = freezeRefType(refType);
        CreditReservationRepository.Reservation existing = reservation(userId, freezeRefType, refId);
        if (existing != null) return sameReservation(existing, amount);
        accounts.findByIdForUpdate(userId);
        existing = reservation(userId, freezeRefType, refId);
        if (existing != null) return sameReservation(existing, amount);

        // Preserve replay safety for rows created before the reservation table existed.
        LedgerEntryEntity legacyFreeze = ledger.findByRef("freeze", freezeRefType, refId);
        if (legacyFreeze != null) {
            int legacyAmount = Math.abs(legacyFreeze.getAmount());
            if (legacyAmount != amount) {
                throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_MISMATCH",
                        "积分预留金额与历史冻结金额不一致。", false);
            }
            if (reservations.insert(newReservation(userId, freezeRefType, refId, legacyAmount, "frozen")) == 0) {
                return sameReservation(reservation(userId, freezeRefType, refId), amount);
            }
            return true;
        }

        if (accounts.freeze(userId, amount, Instant.now()) == 0) return false;
        if (reservations.insert(newReservation(userId, freezeRefType, refId, amount, "frozen")) != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_CONFLICT",
                    "积分预留已被另一笔请求占用。", false);
        }
        appendLedger(userId, "freeze", -amount, freezeRefType, refId, "冻结生成费用");
        return true;
    }

    @Transactional
    public void settle(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        String freezeRefType = freezeRefType(refType);
        CreditReservationRepository.Reservation reservation = reservation(userId, freezeRefType, refId);
        if (ledger.findByRef("settle", refType, refId) != null) {
            requireKnownReservationAmount(reservation, ledger.findByRef("freeze", freezeRefType, refId), amount);
            return;
        }
        if (ledger.findByRef("refund", refType, refId) != null) {
            requireKnownReservationAmount(reservation, ledger.findByRef("freeze", freezeRefType, refId), amount);
            return;
        }
        accounts.findByIdForUpdate(userId);
        if (ledger.findByRef("settle", refType, refId) != null) return;
        if (ledger.findByRef("refund", refType, refId) != null) return;
        reservation = ensureLegacyReservation(userId, freezeRefType, refId, amount, reservation);
        requireReservationAmount(reservation, amount);
        if (!"frozen".equals(reservation.status())) return;
        if (accounts.settle(userId, amount, Instant.now()) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_NOT_FOUND",
                    "积分预留不存在或已经完成结算。", false);
        }
        if (reservations.markSettled(userId, freezeRefType, refId, Instant.now()) != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_NOT_FOUND",
                    "积分预留状态无法完成结算。", false);
        }
        appendLedger(userId, "settle", 0, refType, refId, "生成完成，扣除冻结");
    }

    @Transactional
    public void refund(String userId, int amount, String refType, String refId) {
        if (amount <= 0) return;
        String freezeRefType = freezeRefType(refType);
        CreditReservationRepository.Reservation reservation = reservation(userId, freezeRefType, refId);
        if (ledger.findByRef("refund", refType, refId) != null) {
            requireKnownReservationAmount(reservation, ledger.findByRef("freeze", freezeRefType, refId), amount);
            return;
        }
        if (ledger.findByRef("settle", refType, refId) != null) {
            requireKnownReservationAmount(reservation, ledger.findByRef("freeze", freezeRefType, refId), amount);
            return;
        }
        accounts.findByIdForUpdate(userId);
        if (ledger.findByRef("refund", refType, refId) != null) return;
        if (ledger.findByRef("settle", refType, refId) != null) return;
        reservation = ensureLegacyReservation(userId, freezeRefType, refId, amount, reservation);
        requireReservationAmount(reservation, amount);
        if (!"frozen".equals(reservation.status())) return;
        if (accounts.refund(userId, amount, Instant.now()) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_NOT_FOUND",
                    "积分预留不存在或已经完成结算。", false);
        }
        if (reservations.markRefunded(userId, freezeRefType, refId, Instant.now()) != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_NOT_FOUND",
                    "积分预留状态无法完成退款。", false);
        }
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

    /**
     * Refund a previously deducted turn (agent_turn): credits the account back and
     * writes a single {@code refund} row under {@code <refType>_refund}. The usage
     * reader nets deduct and refund rows, so a full refund reads as zero charged.
     */
    @Transactional
    public void refundDeduct(String userId, int amount, String refType, String refId, String note) {
        if (amount <= 0) return;
        LedgerEntryEntity deduct = ledger.findByRef("deduct", refType, refId);
        if (deduct == null || !userId.equals(deduct.getUserId())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_DEDUCT_NOT_FOUND",
                    "找不到对应的扣费记录，无法退款。", false);
        }
        if (amount > Math.abs(deduct.getAmount())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_REFUND_EXCEEDS_DEDUCT",
                    "退款金额不能超过原扣费金额。", false);
        }
        String refundRefType = refType + "_refund";
        LedgerEntryEntity existing = ledger.findByRef("refund", refundRefType, refId);
        if (existing != null) {
            requireRefundAmount(existing, amount);
            return;
        }
        accounts.findByIdForUpdate(userId);
        existing = ledger.findByRef("refund", refundRefType, refId);
        if (existing != null) {
            requireRefundAmount(existing, amount);
            return;
        }
        ensureAccount(userId);
        accounts.grant(userId, amount, Instant.now());
        appendLedger(userId, "refund", amount, refundRefType, refId, note);
    }

    private static void requireRefundAmount(LedgerEntryEntity refund, int amount) {
        if (refund.getAmount() != amount) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_REFUND_MISMATCH",
                    "退款金额与已有退款记录不一致。", false);
        }
    }

    @Transactional
    public void grant(String userId, int amount, String note) {
        if (amount <= 0) return;
        ensureAccount(userId);
        accounts.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, "admin_grant", UUID.randomUUID().toString(), note);
    }

    /** 幂等按外部引用入账（如 payment_order），重复回调不会重复加分。 */
    @Transactional
    public void grantForRef(String userId, int amount, String refType, String refId, String note) {
        if (amount <= 0) return;
        ensureAccount(userId);
        if (refType != null && refId != null && ledger.countByRef(refType, refId) > 0) return;
        accounts.findByIdForUpdate(userId);
        if (refType != null && refId != null && ledger.countByRef(refType, refId) > 0) return;
        accounts.grant(userId, amount, Instant.now());
        appendLedger(userId, "grant", amount, refType, refId, note);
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

    private CreditReservationRepository.Reservation reservation(String userId, String freezeRefType, String refId) {
        return reservations.find(userId, freezeRefType, refId).orElse(null);
    }

    private CreditReservationRepository.Reservation ensureLegacyReservation(
            String userId,
            String freezeRefType,
            String refId,
            int amount,
            CreditReservationRepository.Reservation existing
    ) {
        if (existing != null) return existing;
        LedgerEntryEntity freeze = ledger.findByRef("freeze", freezeRefType, refId);
        if (freeze == null) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_NOT_FOUND",
                    "积分预留不存在或已经完成结算。", false);
        }
        int legacyAmount = Math.abs(freeze.getAmount());
        CreditReservationRepository.Reservation created = newReservation(
                userId, freezeRefType, refId, legacyAmount > 0 ? legacyAmount : amount, "frozen");
        if (reservations.insert(created) == 1) return created;
        return reservation(userId, freezeRefType, refId);
    }

    private static void requireReservationAmount(CreditReservationRepository.Reservation reservation, int amount) {
        if (reservation == null || reservation.amount() != amount) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_MISMATCH",
                    "结算金额与原始积分预留不一致。", false);
        }
    }

    private static void requireKnownReservationAmount(
            CreditReservationRepository.Reservation reservation, LedgerEntryEntity freeze, int amount) {
        int expected = reservation == null || reservation.amount() <= 0
                ? freeze == null ? -1 : Math.abs(freeze.getAmount())
                : reservation.amount();
        if (expected != amount) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_MISMATCH",
                    "结算金额与原始积分预留不一致。", false);
        }
    }

    private static boolean sameReservation(CreditReservationRepository.Reservation reservation, int amount) {
        if (reservation == null || reservation.amount() != amount) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CREDIT_RESERVATION_MISMATCH",
                    "积分预留金额与原始请求不一致。", false);
        }
        return true;
    }

    private static CreditReservationRepository.Reservation newReservation(
            String userId, String freezeRefType, String refId, int amount, String status) {
        Instant now = Instant.now();
        return new CreditReservationRepository.Reservation(
                "res_" + UUID.randomUUID().toString().replace("-", ""),
                userId, freezeRefType, refId, amount, status, now, now);
    }

    private static String freezeRefType(String refType) {
        if (refType == null) return "";
        if (refType.endsWith("_settle")) return refType.substring(0, refType.length() - 7) + "_freeze";
        if (refType.endsWith("_refund")) return refType.substring(0, refType.length() - 7) + "_freeze";
        return refType;
    }

    private static final class InMemoryCreditReservationRepository implements CreditReservationRepository {
        private final Map<String, Reservation> values = new ConcurrentHashMap<>();

        @Override
        public Optional<Reservation> find(String userId, String freezeRefType, String refId) {
            return Optional.ofNullable(values.get(key(userId, freezeRefType, refId)));
        }

        @Override
        public synchronized int insert(Reservation reservation) {
            return values.putIfAbsent(key(reservation.userId(), reservation.freezeRefType(), reservation.refId()), reservation) == null ? 1 : 0;
        }

        @Override
        public synchronized int markSettled(String userId, String freezeRefType, String refId, Instant now) {
            return mark(userId, freezeRefType, refId, "settled", now);
        }

        @Override
        public synchronized int markRefunded(String userId, String freezeRefType, String refId, Instant now) {
            return mark(userId, freezeRefType, refId, "refunded", now);
        }

        @Override
        public List<String> listFrozenRefs(String freezeRefType, Instant createdBefore, int limit) {
            return values.values().stream()
                    .filter(row -> freezeRefType.equals(row.freezeRefType())
                            && "frozen".equals(row.status())
                            && row.createdAt().isBefore(createdBefore))
                    .sorted((a, b) -> a.createdAt().compareTo(b.createdAt()))
                    .limit(Math.max(0, limit))
                    .map(Reservation::refId)
                    .toList();
        }

        private int mark(String userId, String freezeRefType, String refId, String status, Instant now) {
            String key = key(userId, freezeRefType, refId);
            Reservation current = values.get(key);
            if (current == null || !"frozen".equals(current.status())) return 0;
            values.put(key, new Reservation(current.reservationId(), current.userId(), current.freezeRefType(),
                    current.refId(), current.amount(), status, current.createdAt(), now));
            return 1;
        }

        private static String key(String userId, String freezeRefType, String refId) {
            return userId + "\u0000" + freezeRefType + "\u0000" + refId;
        }
    }
}
