package io.github.lnyocly.zhiying.infrastructure.film.dao;

import io.github.lnyocly.zhiying.infrastructure.film.dao.po.FilmCompileTaskPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IFilmCompileTaskDao {

    String COLUMNS = """
            id as taskId, project_id as projectId, user_id as userId,
            status, error_code as errorCode, error_message as errorMessage,
            result_video_uri as resultVideoUri, result_asset_id as resultAssetId,
            created_at as createdAt, updated_at as updatedAt
            """;

    /** Upsert: the worker re-saves the same task row as it advances through statuses. */
    @Insert("""
            insert into film_compile_task(
              id, project_id, user_id, status, error_code, error_message, result_video_uri, result_asset_id,
              created_at, updated_at
            ) values (
              #{taskId}, #{projectId}, #{userId}, #{status}, #{errorCode}, #{errorMessage}, #{resultVideoUri}, #{resultAssetId},
              #{createdAt}, #{updatedAt}
            )
            on conflict (id) do update set
              status = excluded.status,
              error_code = excluded.error_code,
              error_message = excluded.error_message,
              result_video_uri = excluded.result_video_uri,
              result_asset_id = excluded.result_asset_id,
              updated_at = excluded.updated_at
            """)
    int upsert(FilmCompileTaskPO entity);

    @Select("select " + COLUMNS + " from film_compile_task where id = #{taskId}")
    FilmCompileTaskPO findById(@Param("taskId") String taskId);
}
