package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Map;

@Repository
public class ModelCatalogRepositoryAdapter implements ModelCatalogRepository {
    private final IModelCatalogDao dao;
    public ModelCatalogRepositoryAdapter(IModelCatalogDao dao) { this.dao = dao; }
    public List<Map<String, Object>> listEnabled(String modality) { return dao.listEnabled(modality); }
    public Map<String, Object> findById(String id) { return dao.findById(id); }
    public Map<String, Object> findById(String id, String operation) { return dao.findByIdAndOperation(id, operation); }
}
