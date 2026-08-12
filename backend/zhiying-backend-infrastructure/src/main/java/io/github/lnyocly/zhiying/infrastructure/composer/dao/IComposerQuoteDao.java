package io.github.lnyocly.zhiying.infrastructure.composer.dao;

import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerQuotePO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface IComposerQuoteDao {
    @Select("""
            select quote_id as "quoteId", user_id as "userId", client_request_id as "clientRequestId",
                   draft_fingerprint as "draftFingerprint", draft_json as "draftJson", project_id as "projectId",
                   node_id as "nodeId", model_id as "modelId", modality, operation,
                   estimated_credits as "estimatedCredits", balance, expires_at as "expiresAt",
                   warnings_json as "warningsJson", created_at as "createdAt"
            from composer_quote where quote_id = #{quoteId} and user_id = #{userId}
            """)
    ComposerQuotePO findById(@Param("quoteId") String quoteId, @Param("userId") String userId);

    @Select("""
            select quote_id as "quoteId", user_id as "userId", client_request_id as "clientRequestId",
                   draft_fingerprint as "draftFingerprint", draft_json as "draftJson", project_id as "projectId",
                   node_id as "nodeId", model_id as "modelId", modality, operation,
                   estimated_credits as "estimatedCredits", balance, expires_at as "expiresAt",
                   warnings_json as "warningsJson", created_at as "createdAt"
            from composer_quote where user_id = #{userId} and client_request_id = #{clientRequestId}
            """)
    ComposerQuotePO findByClientRequestId(@Param("userId") String userId,
                                          @Param("clientRequestId") String clientRequestId);

    @Insert("""
            insert into composer_quote
              (quote_id, user_id, client_request_id, draft_fingerprint, draft_json, project_id, node_id,
               model_id, modality, operation, estimated_credits, balance, expires_at, warnings_json, created_at)
            values (#{quoteId}, #{userId}, #{clientRequestId}, #{draftFingerprint}, cast(#{draftJson} as jsonb),
                    #{projectId}, #{nodeId}, #{modelId}, #{modality}, #{operation}, #{estimatedCredits}, #{balance},
                    #{expiresAt}, cast(#{warningsJson} as jsonb), #{createdAt})
            on conflict (user_id, client_request_id) do nothing
            """)
    int insertIfAbsent(ComposerQuotePO quote);

    @Update("""
            update composer_quote
               set draft_fingerprint = #{draftFingerprint}, draft_json = cast(#{draftJson} as jsonb),
                   project_id = #{projectId}, node_id = #{nodeId}, model_id = #{modelId}, modality = #{modality},
                   operation = #{operation}, estimated_credits = #{estimatedCredits}, balance = #{balance},
                   expires_at = #{expiresAt}, warnings_json = cast(#{warningsJson} as jsonb), created_at = #{createdAt}
             where quote_id = #{quoteId} and user_id = #{userId}
            """)
    int update(ComposerQuotePO quote);
}
