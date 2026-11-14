package io.github.lnyocly.zhiying.infrastructure.generation.dao;

import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationBatchItemPO;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationBatchPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IGenerationBatchDao {

    String BATCH_COLUMNS = """
            batch_id as batchId, project_id as projectId, workspace_id as workspaceId,
            session_id as sessionId, owner_user_id as ownerUserId, approval_wait_id as approvalWaitId,
            status, item_count as itemCount, selected_count as selectedCount,
            total_credits as totalCredits, created_at as createdAt, updated_at as updatedAt
            """;

    String ITEM_COLUMNS = """
            batch_id as batchId, item_index as itemIndex,
            original_request_json::text as originalRequestJson,
            effective_request_json::text as effectiveRequestJson,
            overrides_json::text as overridesJson, selected, status,
            current_task_id as currentTaskId, error_json::text as errorJson,
            created_at as createdAt, updated_at as updatedAt
            """;

    @Insert("""
            insert into generation_batch(
              batch_id, project_id, workspace_id, session_id, owner_user_id,
              approval_wait_id, status, item_count, selected_count, total_credits,
              created_at, updated_at
            ) values (
              #{batchId}, #{projectId}, #{workspaceId}, #{sessionId}, #{ownerUserId},
              #{approvalWaitId}, #{status}, #{itemCount}, #{selectedCount}, #{totalCredits},
              #{createdAt}, #{updatedAt}
            )
            on conflict (approval_wait_id) do nothing
            """)
    int insertBatch(GenerationBatchPO batch);

    @Select("select " + BATCH_COLUMNS + " from generation_batch where approval_wait_id = #{approvalWaitId}")
    GenerationBatchPO findByApprovalWaitId(@Param("approvalWaitId") String approvalWaitId);

    @Insert("""
            insert into generation_batch_item(
              batch_id, item_index, original_request_json, effective_request_json,
              overrides_json, selected, status, current_task_id, error_json,
              created_at, updated_at
            ) values (
              #{batchId}, #{itemIndex}, cast(#{originalRequestJson} as jsonb),
              cast(#{effectiveRequestJson} as jsonb), cast(#{overridesJson} as jsonb),
              #{selected}, #{status}, #{currentTaskId}, cast(#{errorJson} as jsonb),
              #{createdAt}, #{updatedAt}
            )
            """)
    int insertItem(GenerationBatchItemPO item);

    @Select("select " + ITEM_COLUMNS + " from generation_batch_item "
            + "where batch_id = #{batchId} order by item_index")
    List<GenerationBatchItemPO> listItems(@Param("batchId") String batchId);

    @Update("""
            update generation_batch_item
            set current_task_id = #{taskId}, effective_request_json = cast(#{effectiveRequestJson} as jsonb),
                overrides_json = cast(#{overridesJson} as jsonb), status = #{status},
                updated_at = #{updatedAt}
            where batch_id = #{batchId} and item_index = #{itemIndex}
            """)
    int updateItemTask(@Param("batchId") String batchId,
                       @Param("itemIndex") int itemIndex,
                       @Param("taskId") String taskId,
                       @Param("effectiveRequestJson") String effectiveRequestJson,
                       @Param("overridesJson") String overridesJson,
                       @Param("status") String status,
                       @Param("updatedAt") Instant updatedAt);
}
