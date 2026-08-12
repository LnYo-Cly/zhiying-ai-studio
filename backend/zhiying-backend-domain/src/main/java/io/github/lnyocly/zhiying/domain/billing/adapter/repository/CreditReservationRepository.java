package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import java.time.Instant;
import java.util.Optional;

/** Durable reservation identity used to isolate one task's frozen credits. */
public interface CreditReservationRepository {
    Optional<Reservation> find(String userId, String freezeRefType, String refId);

    int insert(Reservation reservation);

    int markSettled(String userId, String freezeRefType, String refId, Instant now);

    int markRefunded(String userId, String freezeRefType, String refId, Instant now);

    record Reservation(
            String reservationId,
            String userId,
            String freezeRefType,
            String refId,
            int amount,
            String status,
            Instant createdAt,
            Instant updatedAt
    ) {
    }
}
