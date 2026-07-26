package io.github.lnyocly.zhiying.billing.persistence;

import java.time.Instant;

public class CreditAccountRow {
    private String userId;
    private int balance;
    private int frozen;
    private Instant updatedAt;

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public int getBalance() { return balance; }
    public void setBalance(int balance) { this.balance = balance; }
    public int getFrozen() { return frozen; }
    public void setFrozen(int frozen) { this.frozen = frozen; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
