package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.Platform;

import java.util.List;
import java.util.Optional;

public interface PlatformRepository {

    List<Platform> listEnabled();

    Optional<Platform> findByCode(String platformCode);
}
