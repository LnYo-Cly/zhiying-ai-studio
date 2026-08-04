package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ICreditLedgerDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.LedgerPO;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public class CreditLedgerRepositoryAdapter implements CreditLedgerRepository {
    private final ICreditLedgerDao dao;
    public CreditLedgerRepositoryAdapter(ICreditLedgerDao dao) { this.dao = dao; }
    public int insert(LedgerEntryEntity entry) { return dao.insert(toPO(entry)); }
    public List<LedgerEntryEntity> listByUser(String userId, int limit) { return dao.listByUser(userId, limit).stream().map(CreditLedgerRepositoryAdapter::toEntity).toList(); }
    public int countByRef(String refType, String refId) { return dao.countByRef(refType, refId); }
    public LedgerEntryEntity findByRef(String type, String refType, String refId) { return toEntity(dao.findByRef(type, refType, refId)); }
    private static LedgerEntryEntity toEntity(LedgerPO po) {
        if (po == null) return null;
        LedgerEntryEntity entity = new LedgerEntryEntity();
        entity.setId(po.getId()); entity.setUserId(po.getUserId()); entity.setType(po.getType()); entity.setAmount(po.getAmount());
        entity.setBalanceAfter(po.getBalanceAfter()); entity.setRefType(po.getRefType()); entity.setRefId(po.getRefId());
        entity.setNote(po.getNote()); entity.setCreatedAt(po.getCreatedAt());
        return entity;
    }
    private static LedgerPO toPO(LedgerEntryEntity entity) {
        LedgerPO po = new LedgerPO();
        po.setId(entity.getId()); po.setUserId(entity.getUserId()); po.setType(entity.getType()); po.setAmount(entity.getAmount());
        po.setBalanceAfter(entity.getBalanceAfter()); po.setRefType(entity.getRefType()); po.setRefId(entity.getRefId());
        po.setNote(entity.getNote()); po.setCreatedAt(entity.getCreatedAt());
        return po;
    }
}
