package io.github.lnyocly.zhiying.domain.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;

import java.util.Optional;

public interface ComposerQuoteRepository {
    Optional<ComposerQuote> findById(String quoteId, String userId);

    Optional<ComposerQuote> findByClientRequestId(String userId, String clientRequestId);

    boolean insertIfAbsent(ComposerQuote quote);

    void update(ComposerQuote quote);
}
