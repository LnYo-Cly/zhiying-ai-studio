package io.github.lnyocly.zhiying.cases.billing;

import java.util.List;
import java.util.Map;

class ProviderRouteCaseImpl implements ProviderRouteCase {
    @Override public List<Map<String, Object>> listRoutes(String modelId) { throw new UnsupportedOperationException(); }
    @Override public String saveRoute(String modelId, String providerInstanceId, String credentialId, String modality, String operation, int priority, int weight, boolean enabled) { throw new UnsupportedOperationException(); }
    @Override public boolean deleteRoute(String modelId, String routeId) { throw new UnsupportedOperationException(); }
}
