package io.github.lnyocly.zhiying.infrastructure.portal.adapter.repository;

import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalAnnouncementRepository;
import io.github.lnyocly.zhiying.domain.portal.model.AnnouncementEntity;
import io.github.lnyocly.zhiying.infrastructure.portal.dao.IPortalAnnouncementAdminDao;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class PortalAnnouncementRepositoryAdapter implements PortalAnnouncementRepository {

    private final IPortalAnnouncementAdminDao dao;

    public PortalAnnouncementRepositoryAdapter(IPortalAnnouncementAdminDao dao) {
        this.dao = dao;
    }

    @Override
    public List<AnnouncementEntity> findAll() {
        return dao.findAll();
    }

    @Override
    public AnnouncementEntity findById(String id) {
        return dao.findById(id);
    }

    @Override
    public int upsert(AnnouncementEntity entity) {
        return dao.upsert(entity);
    }

    @Override
    public int deleteById(String id) {
        return dao.deleteById(id);
    }
}
