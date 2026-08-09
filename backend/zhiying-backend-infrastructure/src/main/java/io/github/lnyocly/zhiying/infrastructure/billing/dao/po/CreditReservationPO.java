package io.github.lnyocly.zhiying.infrastructure.billing.dao.po;

import java.time.Instant;

public class CreditReservationPO {
    private String reservationId;
    private String userId;
    private String freezeRefType;
    private String refId;
    private int amount;
    private String status;
    private Instant createdAt;
    private Instant updatedAt;

    public String getReservationId() { return reservationId; }
    public void setReservationId(String reservationId) { this.reservationId = reservationId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getFreezeRefType() { return freezeRefType; }
    public void setFreezeRefType(String freezeRefType) { this.freezeRefType = freezeRefType; }
    public String getRefId() { return refId; }
    public void setRefId(String refId) { this.refId = refId; }
    public int getAmount() { return amount; }
    public void setAmount(int amount) { this.amount = amount; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
