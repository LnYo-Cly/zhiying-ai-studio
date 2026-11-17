package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.trigger.http.generation.GenerationBatchController;
import io.github.lnyocly.zhiying.trigger.http.support.ApiExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Y7-PR3 遗留 ①：看板刷新/切回会话的恢复入口。命中返回与 {@code detail} 同构的批详情；
 * 未知会话、空会话与跨用户一律 404 GENERATION_BATCH_NOT_FOUND（不泄露存在性）。
 */
class GenerationBatchLatestTest {

    private static final String USER = "u_1";
    private static final String OTHER_USER = "u_2";
    private static final String SESSION = "ses_1";

    private final GenerationBatchRepository batches = mock(GenerationBatchRepository.class);
    private final AssetRepository assets = mock(AssetRepository.class);
    private final CurrentUserPort currentUser = () -> USER;
    private final GenerationBatchControl control = new GenerationBatchControl(
            batches, mock(GenerationTaskRepository.class), mock(GenerationTaskCaseImpl.class),
            mock(GenerationBatchPreflight.class), mock(GenerationJobQueue.class), currentUser,
            assets, new ObjectMapper().findAndRegisterModules(), null);

    @Test
    void latestForSessionReturnsTheOwnersLatestBatchInTheSameShapeAsDetail() {
        when(batches.findLatestBySession(SESSION, USER)).thenReturn(batch("batch_latest", USER, "running"));
        when(batches.listItems("batch_latest")).thenReturn(List.of(
                item("batch_latest", 0, "succeeded"), item("batch_latest", 1, "running")));

        Map<String, Object> view = control.latestForSession(SESSION);

        assertEquals("batch_latest", view.get("batchId"));
        assertEquals("running", view.get("status"));
        assertEquals(2, view.get("itemCount"));
        assertEquals(2, ((List<?>) view.get("items")).size());
        // 与 detail 同一 view：会话刷新拿到的字段与 GET /{batchId} 完全一致。
        when(batches.findById("batch_latest")).thenReturn(batch("batch_latest", USER, "running"));
        assertEquals(control.detail("batch_latest"), view);
    }

    @Test
    void unknownSessionIsTheSame404AsAnUnknownBatch() {
        when(batches.findLatestBySession("ses_unknown", USER)).thenReturn(null);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> control.latestForSession("ses_unknown"));

        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("GENERATION_BATCH_NOT_FOUND", problem.code());
    }

    @Test
    void blankOrMissingSessionNeverReachesTheDao() {
        for (String sessionId : new String[]{null, "", "  "}) {
            ApiProblem problem = assertThrows(ApiProblem.class, () -> control.latestForSession(sessionId));
            assertEquals("GENERATION_BATCH_NOT_FOUND", problem.code());
        }
        verify(batches, never()).findLatestBySession(anyString(), anyString());
    }

    @Test
    void lookupIsAlwaysScopedToTheAuthenticatedOwner() {
        // 归属限定在查询条件里：别人的会话批不可能被这条路径查到，因此也不需要额外分支。
        when(batches.findLatestBySession(SESSION, OTHER_USER)).thenReturn(batch("batch_1", OTHER_USER, "running"));
        when(batches.findLatestBySession(SESSION, USER)).thenReturn(null);

        assertThrows(ApiProblem.class, () -> control.latestForSession(SESSION));
        verify(batches).findLatestBySession(SESSION, USER);
    }

    @Test
    void controllerServesLatestAndKeepsThe404Envelope() throws Exception {
        GenerationBatchControl stub = mock(GenerationBatchControl.class);
        when(stub.latestForSession("ses_ok")).thenReturn(Map.of("batchId", "batch_latest", "status", "succeeded"));
        when(stub.latestForSession("ses_missing")).thenThrow(new ApiProblem(
                HttpStatus.NOT_FOUND, "GENERATION_BATCH_NOT_FOUND", "generation batch not found", false));
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new GenerationBatchController(stub))
                .setControllerAdvice(new ApiExceptionHandler()).build();

        mvc.perform(get("/api/v1/generation-batches/latest").param("sessionId", "ses_ok"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batchId").value("batch_latest"));

        mvc.perform(get("/api/v1/generation-batches/latest").param("sessionId", "ses_missing"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("GENERATION_BATCH_NOT_FOUND"));

        // /latest 是字面段：不会被 /{batchId} 抢走。
        verify(stub, never()).detail(anyString());
    }

    private static GenerationBatchEntity batch(String batchId, String ownerUserId, String batchStatus) {
        GenerationBatchEntity batch = new GenerationBatchEntity();
        batch.setBatchId(batchId);
        batch.setApprovalWaitId("wait_" + batchId);
        batch.setOwnerUserId(ownerUserId);
        batch.setSessionId(SESSION);
        batch.setStatus(batchStatus);
        batch.setItemCount(2);
        batch.setSelectedCount(2);
        batch.setTotalCredits(2);
        batch.setCreatedAt(Instant.parse("2026-01-01T00:00:00Z"));
        batch.setUpdatedAt(Instant.parse("2026-01-01T00:01:00Z"));
        return batch;
    }

    private static GenerationBatchItemEntity item(String batchId, int index, String itemStatus) {
        GenerationBatchItemEntity item = new GenerationBatchItemEntity();
        item.setBatchId(batchId);
        item.setItemIndex(index);
        item.setSelected(true);
        item.setStatus(itemStatus);
        item.setEffectiveRequestJson("{\"modelId\":\"video-a\",\"spec\":{\"count\":1}}");
        return item;
    }
}
