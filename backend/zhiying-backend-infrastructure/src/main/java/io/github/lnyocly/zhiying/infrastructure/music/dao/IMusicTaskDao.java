package io.github.lnyocly.zhiying.infrastructure.music.dao;

import io.github.lnyocly.zhiying.infrastructure.music.dao.po.MusicTaskPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IMusicTaskDao {

    String COLUMNS = """
            id as taskId, project_id as projectId, user_id as userId,
            provider_task_id as providerTaskId,
            status, error_code as errorCode, error_message as errorMessage,
            result_audio_uri as resultAudioUri, asset_id as assetId,
            created_at as createdAt, updated_at as updatedAt
            """;

    /** Upsert: the worker re-saves the same task row as it advances through statuses. */
    @Insert("""
            insert into music_task(
              id, project_id, user_id, provider_task_id, status, error_code, error_message,
              result_audio_uri, asset_id, created_at, updated_at
            ) values (
              #{taskId}, #{projectId}, #{userId}, #{providerTaskId}, #{status}, #{errorCode}, #{errorMessage},
              #{resultAudioUri}, #{assetId}, #{createdAt}, #{updatedAt}
            )
            on conflict (id) do update set
              provider_task_id = excluded.provider_task_id,
              status = excluded.status,
              error_code = excluded.error_code,
              error_message = excluded.error_message,
              result_audio_uri = excluded.result_audio_uri,
              asset_id = excluded.asset_id,
              updated_at = excluded.updated_at
            """)
    int upsert(MusicTaskPO entity);

    @Select("select " + COLUMNS + " from music_task where id = #{taskId}")
    MusicTaskPO findById(@Param("taskId") String taskId);
}
