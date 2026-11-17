package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Refund netting is a SQL contract: {@code agent_turn} deduct rows and their
 * {@code agent_turn_refund} counterparts must cancel in the usage reader.
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class CreditLedgerRefundDbTest {

    private static final String OWNER = "usr_refund_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    private static final String RUN_FULL = "run_full_" + OWNER;
    private static final String RUN_PARTIAL = "run_partial_" + OWNER;
    private static final String RUN_PLAIN = "run_plain_" + OWNER;

    @Autowired
    CreditLedgerRepository ledger;

    @Autowired
    UserRepository users;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from billing_credit_ledger where user_id = ?", OWNER);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    @Test
    void fullAndPartialRefundsReduceTheNetDeduction() {
        Instant now = Instant.now();
        users.insert(new UserEntity(OWNER, OWNER + "@test.io", OWNER + "@test.io",
                "refund owner", "active", now, now));

        ledger.insert(entry("deduct", -10, "agent_turn", RUN_FULL));
        ledger.insert(entry("refund", 10, "agent_turn_refund", RUN_FULL));
        ledger.insert(entry("deduct", -10, "agent_turn", RUN_PARTIAL));
        ledger.insert(entry("refund", 4, "agent_turn_refund", RUN_PARTIAL));
        ledger.insert(entry("deduct", -7, "agent_turn", RUN_PLAIN));

        var net = ledger.sumDeductedByRefs("agent_turn", List.of(RUN_FULL, RUN_PARTIAL, RUN_PLAIN));

        assertTrue(net.containsKey(RUN_FULL));
        assertEquals(0L, net.get(RUN_FULL));
        assertEquals(6L, net.getOrDefault(RUN_PARTIAL, 0L));
        assertEquals(7L, net.getOrDefault(RUN_PLAIN, 0L));
    }

    private LedgerEntryEntity entry(String type, int amount, String refType, String refId) {
        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setId("led_" + UUID.randomUUID().toString().replace("-", ""));
        entry.setUserId(OWNER);
        entry.setType(type);
        entry.setAmount(amount);
        entry.setBalanceAfter(0);
        entry.setRefType(refType);
        entry.setRefId(refId);
        entry.setNote("refund netting test");
        entry.setCreatedAt(Instant.now());
        return entry;
    }
}
