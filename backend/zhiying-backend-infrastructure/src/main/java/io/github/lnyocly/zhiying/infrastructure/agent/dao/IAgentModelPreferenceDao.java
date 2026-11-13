package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IAgentModelPreferenceDao {

    @Select("select thinking_level from agent_model_preference " +
            "where user_id = #{userId} and model_id = #{modelId}")
    String findThinkingLevel(@Param("userId") String userId, @Param("modelId") String modelId);

    @Insert("insert into agent_model_preference (user_id, model_id, thinking_level, updated_at) " +
            "values (#{userId}, #{modelId}, #{level}, now()) " +
            "on conflict (user_id, model_id) do update set " +
            "thinking_level = excluded.thinking_level, updated_at = excluded.updated_at")
    int upsertThinkingLevel(@Param("userId") String userId, @Param("modelId") String modelId,
                            @Param("level") String level);
}
