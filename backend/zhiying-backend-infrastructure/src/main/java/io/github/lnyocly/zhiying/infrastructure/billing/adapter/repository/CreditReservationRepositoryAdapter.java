package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ICreditReservationDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.CreditReservationPO;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;

@Repository
public class CreditReservationRepositoryAdapter implements CreditReservationRepository {
    private final ICreditReservationDao dao;

    public CreditReservationRepositoryAdapter(ICreditReservationDao dao) {
        this.dao = dao;
    }

    @Override
    public Optional<Reservation> find(String userId, String freezeRefType, String refId) {
        return Optional.ofNullable(dao.find(userId, freezeRefType, refId))
                .map(CreditReservationRepositoryAdapter::toDomain);
    }

    @Override
    public int insert(Reservation reservation) {
        return dao.insert(toPo(reservation));
    }

    @Override
    public int markSettled(String userId, String freezeRefType, String refId, Instant now) {
        return dao.markSettled(userId, freezeRefType, refId, now);
    }

    @Override
    public int markRefunded(String userId, String freezeRefType, String refId, Instant now) {
        return dao.markRefunded(userId, freezeRefType, refId, now);
    }

    @Override
    public java.util.List<String> listFrozenRefs(String freezeRefType, Instant createdBefore, int limit) {
        return dao.listFrozenRefs(freezeRefType, createdBefore, limit);
    }

    private static Reservation toDomain(CreditReservationPO po) {
        return new Reservation(po.getReservationId(), po.getUserId(), po.getFreezeRefType(), po.getRefId(),
                po.getAmount(), po.getStatus(), po.getCreatedAt(), po.getUpdatedAt());
    }

    private static CreditReservationPO toPo(Reservation value) {
        CreditReservationPO po = new CreditReservationPO();
        po.setReservationId(value.reservationId());
        po.setUserId(value.userId());
        po.setFreezeRefType(value.freezeRefType());
        po.setRefId(value.refId());
        po.setAmount(value.amount());
        po.setStatus(value.status());
        po.setCreatedAt(value.createdAt());
        po.setUpdatedAt(value.updatedAt());
        return po;
    }
}
