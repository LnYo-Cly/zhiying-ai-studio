package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.portal.dto.AnnouncementResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.SaveAnnouncementRequestDTO;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalAnnouncementRepository;
import io.github.lnyocly.zhiying.domain.portal.model.AnnouncementEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PortalAnnouncementAdminCaseTest {

    private final Map<String, AnnouncementEntity> store = new LinkedHashMap<>();
    private final PortalAnnouncementAdminCaseImpl service = new PortalAnnouncementAdminCaseImpl(
            new PortalAnnouncementRepository() {
                @Override
                public List<AnnouncementEntity> findAll() {
                    return List.copyOf(store.values());
                }

                @Override
                public AnnouncementEntity findById(String id) {
                    return store.get(id);
                }

                @Override
                public int upsert(AnnouncementEntity announcement) {
                    store.put(announcement.getId(), announcement);
                    return 1;
                }

                @Override
                public int deleteById(String id) {
                    return store.remove(id) == null ? 0 : 1;
                }
            });

    @Test
    void rejectsHalfBlankActionPairAsBadRequestInsteadOfPersistingBrokenRow() {
        for (SaveAnnouncementRequestDTO bad : List.of(
                new SaveAnnouncementRequestDTO("ann-1", "公告", "正文", "route", "   ", null, true, true, 0),
                new SaveAnnouncementRequestDTO("ann-2", "公告", "正文", "  ", "/canvas", null, true, true, 0))) {
            ApiProblem problem = assertThrows(ApiProblem.class, () -> service.save(bad));
            assertEquals(HttpStatus.BAD_REQUEST, problem.status());
            assertEquals("announcement.invalid_action", problem.code());
        }
        assertEquals(0, store.size());
    }

    @Test
    void treatsBothBlankActionFieldsAsNullPair() {
        AnnouncementResponseDTO saved = service.save(
                new SaveAnnouncementRequestDTO("ann-ok", "公告", "正文", "  ", "", null, true, true, 1));
        assertNull(saved.actionType());
        assertNull(saved.actionRef());
    }
}
