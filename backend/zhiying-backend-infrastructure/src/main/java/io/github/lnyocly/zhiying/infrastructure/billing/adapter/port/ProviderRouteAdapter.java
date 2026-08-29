package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderRoutePort;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderRouteDao;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
public class ProviderRouteAdapter implements ProviderRoutePort {

    private final IProviderRouteDao routeDao;

    public ProviderRouteAdapter(IProviderRouteDao routeDao) { this.routeDao = routeDao; }

    @Override
    public List<Map<String, Object>> listRoutes(String modelId) {
        return routeDao.listByModel(modelId);
    }

    @Override
    public String saveRoute(String modelId, String providerInstanceId, String credentialId,
                            String modality, String operation, int priority, int weight, boolean enabled) {
        String routeId = "route_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        routeDao.insert(routeId, modelId, providerInstanceId, credentialId, modality, operation, priority, weight, enabled);
        return routeId;
    }

    @Override
    public boolean deleteRoute(String modelId, String routeId) {
        return routeDao.delete(modelId, routeId) > 0;
    }
}
