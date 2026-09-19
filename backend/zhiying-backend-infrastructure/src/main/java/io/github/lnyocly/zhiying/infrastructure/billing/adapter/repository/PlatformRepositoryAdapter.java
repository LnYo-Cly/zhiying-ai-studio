package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PlatformRepository;
import io.github.lnyocly.zhiying.domain.billing.model.Platform;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IPlatformDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.PlatformPO;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public class PlatformRepositoryAdapter implements PlatformRepository {

    private final IPlatformDao dao;

    public PlatformRepositoryAdapter(IPlatformDao dao) {
        this.dao = dao;
    }

    @Override
    public List<Platform> listEnabled() {
        return dao.listEnabled().stream().map(PlatformRepositoryAdapter::toDomain).toList();
    }

    @Override
    public Optional<Platform> findByCode(String platformCode) {
        return Optional.ofNullable(dao.findByCode(platformCode)).map(PlatformRepositoryAdapter::toDomain);
    }

    private static Platform toDomain(PlatformPO po) {
        return new Platform(po.getPlatformCode(), po.getDisplayName(), po.getProtocol(), po.isEnabled());
    }
}
