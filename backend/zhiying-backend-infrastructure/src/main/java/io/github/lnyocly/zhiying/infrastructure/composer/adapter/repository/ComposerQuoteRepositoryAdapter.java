package io.github.lnyocly.zhiying.infrastructure.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerQuoteRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.IComposerQuoteDao;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerQuotePO;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public class ComposerQuoteRepositoryAdapter implements ComposerQuoteRepository {
    private final IComposerQuoteDao dao;

    public ComposerQuoteRepositoryAdapter(IComposerQuoteDao dao) {
        this.dao = dao;
    }

    @Override
    public Optional<ComposerQuote> findById(String quoteId, String userId) {
        return Optional.ofNullable(dao.findById(quoteId, userId)).map(ComposerQuoteRepositoryAdapter::toDomain);
    }

    @Override
    public Optional<ComposerQuote> findByClientRequestId(String userId, String clientRequestId) {
        return Optional.ofNullable(dao.findByClientRequestId(userId, clientRequestId))
                .map(ComposerQuoteRepositoryAdapter::toDomain);
    }

    @Override
    public boolean insertIfAbsent(ComposerQuote quote) {
        return dao.insertIfAbsent(toPo(quote)) == 1;
    }

    @Override
    public void update(ComposerQuote quote) {
        dao.update(toPo(quote));
    }

    private static ComposerQuote toDomain(ComposerQuotePO po) {
        return new ComposerQuote(po.getQuoteId(), po.getUserId(), po.getClientRequestId(), po.getDraftFingerprint(),
                po.getDraftJson(), po.getProjectId(), po.getNodeId(), po.getModelId(), po.getModality(),
                po.getOperation(), po.getEstimatedCredits(), po.getBalance(), po.getExpiresAt(),
                po.getWarningsJson(), po.getCreatedAt());
    }

    private static ComposerQuotePO toPo(ComposerQuote value) {
        ComposerQuotePO po = new ComposerQuotePO();
        po.setQuoteId(value.quoteId()); po.setUserId(value.userId()); po.setClientRequestId(value.clientRequestId());
        po.setDraftFingerprint(value.draftFingerprint()); po.setDraftJson(value.draftJson());
        po.setProjectId(value.projectId()); po.setNodeId(value.nodeId()); po.setModelId(value.modelId());
        po.setModality(value.modality()); po.setOperation(value.operation());
        po.setEstimatedCredits(value.estimatedCredits()); po.setBalance(value.balance());
        po.setExpiresAt(value.expiresAt()); po.setWarningsJson(value.warningsJson()); po.setCreatedAt(value.createdAt());
        return po;
    }
}
