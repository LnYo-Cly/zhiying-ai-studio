package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ICreditAccountDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.CreditAccountPO;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class CreditAccountRepositoryAdapter implements CreditAccountRepository {
    private final ICreditAccountDao dao;
    public CreditAccountRepositoryAdapter(ICreditAccountDao dao) { this.dao = dao; }
    public CreditAccountEntity findById(String userId) { return toEntity(dao.findById(userId)); }
    public CreditAccountEntity findByIdForUpdate(String userId) { return toEntity(dao.findByIdForUpdate(userId)); }
    public int upsert(String userId, int balance, int frozen, Instant now) { return dao.upsert(userId, balance, frozen, now); }
    public int freeze(String userId, int amount, Instant now) { return dao.freeze(userId, amount, now); }
    public int settle(String userId, int amount, Instant now) { return dao.settle(userId, amount, now); }
    public int refund(String userId, int amount, Instant now) { return dao.refund(userId, amount, now); }
    public int deduct(String userId, int amount, Instant now) { return dao.deduct(userId, amount, now); }
    public int grant(String userId, int amount, Instant now) { return dao.grant(userId, amount, now); }
    public List<CreditAccountEntity> listAll() { return dao.listAll().stream().map(CreditAccountRepositoryAdapter::toEntity).toList(); }
    private static CreditAccountEntity toEntity(CreditAccountPO po) {
        if (po == null) return null;
        CreditAccountEntity entity = new CreditAccountEntity();
        entity.setUserId(po.getUserId()); entity.setBalance(po.getBalance()); entity.setFrozen(po.getFrozen()); entity.setUpdatedAt(po.getUpdatedAt());
        return entity;
    }
}
