package io.github.lnyocly.zhiying.cases.library;

import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

final class RecordingTransactionManager implements PlatformTransactionManager {

    private final AtomicBoolean active = new AtomicBoolean(false);
    private final AtomicInteger commits = new AtomicInteger();

    boolean isActive() {
        return active.get();
    }

    int commits() {
        return commits.get();
    }

    @Override
    public TransactionStatus getTransaction(TransactionDefinition definition) {
        active.set(true);
        return new SimpleTransactionStatus();
    }

    @Override
    public void commit(TransactionStatus status) {
        active.set(false);
        commits.incrementAndGet();
    }

    @Override
    public void rollback(TransactionStatus status) {
        active.set(false);
    }
}
