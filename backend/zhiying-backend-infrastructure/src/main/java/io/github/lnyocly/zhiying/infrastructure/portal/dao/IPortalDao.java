package io.github.lnyocly.zhiying.infrastructure.portal.dao;

import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Mapper
public interface IPortalDao {
    @Select("""
            select id, label, body, action_type as \"actionType\", action_ref as \"actionRef\",
                   expires_at as \"expiresAt\", dismissible
            from portal_announcement
            where enabled and (expires_at is null or expires_at > #{now})
            order by sort_order, id
            limit 1
            """)
    Map<String, Object> loadAnnouncement(@Param("now") Instant now);

    @Select("""
            select id, title, description, dismissible, expires_at as \"expiresAt\"
            from portal_campaign
            where enabled and (expires_at is null or expires_at > #{now})
            order by created_at desc, id desc
            limit 1
            """)
    Map<String, Object> loadCampaign(@Param("now") Instant now);

    @Select("""
            select id, title, description, image_asset_id as \"imageAssetId\",
                   video_asset_id as \"videoAssetId\", action_type as \"actionType\",
                   action_ref as \"actionRef\", sort_order as \"sortOrder\"
            from portal_campaign_slide
            where campaign_id = #{campaignId} and enabled
            order by sort_order, id
            """)
    List<Map<String, Object>> listCampaignSlides(@Param("campaignId") String campaignId);

    @Select("""
            select id, title, image_asset_id as \"imageAssetId\", video_asset_id as \"videoAssetId\",
                   action_type as \"actionType\", action_ref as \"actionRef\", sort_order as \"sortOrder\", enabled
            from portal_banner
            where enabled
            order by sort_order, id
            """)
    List<Map<String, Object>> listBanners();

    @Select("""
            select id, label, sort_order as \"sortOrder\"
            from portal_category
            where enabled
            order by sort_order, id
            """)
    List<Map<String, Object>> listCategories();

    @Select("""
            <script>
            select id, owner_user_id as \"ownerUserId\", project_id as \"projectId\",
                   category_id as \"categoryId\", work_type as \"workType\", title, description,
                   video_asset_id as \"videoAssetId\", cover_asset_id as \"coverAssetId\",
                   process_visibility as \"processVisibility\", tip_minimum_credits as \"tipMinimumCredits\",
                   client_request_id as \"clientRequestId\", request_fingerprint as \"requestFingerprint\",
                   status, work_id as \"workId\", rejection_code as \"rejectionCode\",
                   rejection_message as \"rejectionMessage\", author_display_name as \"authorDisplayName\",
                   author_avatar_asset_id as \"authorAvatarAssetId\", views, likes,
                   process_count as \"processCount\", published_at as \"publishedAt\",
                   created_at as \"createdAt\", updated_at as \"updatedAt\"
            from portal_publication
            where status = 'published'
            <if test=\"categoryId != null and categoryId != ''\">and category_id = #{categoryId}</if>
            <if test=\"query != null and query != ''\">and (title ilike concat('%', #{query}, '%') or description ilike concat('%', #{query}, '%'))</if>
            <if test=\"beforePublishedAt != null\">
              and (published_at &lt; #{beforePublishedAt}
                or (published_at = #{beforePublishedAt} and id &lt; #{beforeId}))
            </if>
            order by published_at desc, id desc
            limit #{limit}
            </script>
            """)
    List<Map<String, Object>> listPublished(
            @Param("categoryId") String categoryId,
            @Param("query") String query,
            @Param("beforePublishedAt") Instant beforePublishedAt,
            @Param("beforeId") String beforeId,
            @Param("limit") int limit
    );

    @Select("""
            select id, owner_user_id as \"ownerUserId\", project_id as \"projectId\",
                   category_id as \"categoryId\", work_type as \"workType\", title, description,
                   video_asset_id as \"videoAssetId\", cover_asset_id as \"coverAssetId\",
                   process_visibility as \"processVisibility\", tip_minimum_credits as \"tipMinimumCredits\",
                   client_request_id as \"clientRequestId\", request_fingerprint as \"requestFingerprint\",
                   status, work_id as \"workId\", rejection_code as \"rejectionCode\",
                   rejection_message as \"rejectionMessage\", author_display_name as \"authorDisplayName\",
                   author_avatar_asset_id as \"authorAvatarAssetId\", views, likes,
                   process_count as \"processCount\", published_at as \"publishedAt\",
                   created_at as \"createdAt\", updated_at as \"updatedAt\"
            from portal_publication
            where owner_user_id = #{ownerUserId} and client_request_id = #{clientRequestId}
            """)
    Map<String, Object> findByOwnerAndRequestId(@Param("ownerUserId") String ownerUserId,
                                                 @Param("clientRequestId") String clientRequestId);

    @Insert("""
            insert into portal_publication
                (id, owner_user_id, project_id, category_id, work_type, title, description,
                 video_asset_id, cover_asset_id, process_visibility, tip_minimum_credits,
                 client_request_id, request_fingerprint, status, work_id, rejection_code,
                 rejection_message, author_display_name, author_avatar_asset_id, views, likes,
                 process_count, published_at, created_at, updated_at)
            values
                (#{id}, #{ownerUserId}, #{projectId}, #{categoryId}, #{workType}, #{title}, #{description},
                 #{videoAssetId}, #{coverAssetId}, #{processVisibility}, #{tipMinimumCredits},
                 #{clientRequestId}, #{requestFingerprint}, #{status}, #{workId}, #{rejectionCode},
                 #{rejectionMessage}, #{authorDisplayName}, #{authorAvatarAssetId}, #{views}, #{likes},
                 #{processCount}, #{publishedAt}, #{createdAt}, #{updatedAt})
            on conflict (owner_user_id, client_request_id) do nothing
            """)
    int insertPublication(PortalPublication publication);

    @Select("""
            <script>
            select id, owner_user_id as "ownerUserId", project_id as "projectId",
                   category_id as "categoryId", work_type as "workType", title, description,
                   video_asset_id as "videoAssetId", cover_asset_id as "coverAssetId",
                   process_visibility as "processVisibility", tip_minimum_credits as "tipMinimumCredits",
                   client_request_id as "clientRequestId", request_fingerprint as "requestFingerprint",
                   status, work_id as "workId", rejection_code as "rejectionCode",
                   rejection_message as "rejectionMessage", author_display_name as "authorDisplayName",
                   author_avatar_asset_id as "authorAvatarAssetId", views, likes,
                   process_count as "processCount", published_at as "publishedAt",
                   created_at as "createdAt", updated_at as "updatedAt"
            from portal_publication
            <where>
              <if test="status != null and status != ''">and status = #{status}</if>
            </where>
            order by created_at desc, id desc
            limit #{limit}
            </script>
            """)
    List<Map<String, Object>> listForAdmin(@Param("status") String status, @Param("limit") int limit);

    @Select("""
            select id, owner_user_id as "ownerUserId", project_id as "projectId",
                   category_id as "categoryId", work_type as "workType", title, description,
                   video_asset_id as "videoAssetId", cover_asset_id as "coverAssetId",
                   process_visibility as "processVisibility", tip_minimum_credits as "tipMinimumCredits",
                   client_request_id as "clientRequestId", request_fingerprint as "requestFingerprint",
                   status, work_id as "workId", rejection_code as "rejectionCode",
                   rejection_message as "rejectionMessage", author_display_name as "authorDisplayName",
                   author_avatar_asset_id as "authorAvatarAssetId", views, likes,
                   process_count as "processCount", published_at as "publishedAt",
                   created_at as "createdAt", updated_at as "updatedAt"
            from portal_publication
            where id = #{id}
            """)
    Map<String, Object> findPublicationById(@Param("id") String id);

    @Update("""
            update portal_publication
            set status = #{nextStatus},
                work_id = #{workId},
                rejection_code = #{rejectionCode},
                rejection_message = #{rejectionMessage},
                published_at = #{publishedAt},
                updated_at = #{updatedAt}
            where id = #{id} and status = #{expectedStatus}
            """)
    int updatePublicationReview(
            @Param("id") String id,
            @Param("expectedStatus") String expectedStatus,
            @Param("nextStatus") String nextStatus,
            @Param("workId") String workId,
            @Param("rejectionCode") String rejectionCode,
            @Param("rejectionMessage") String rejectionMessage,
            @Param("publishedAt") Instant publishedAt,
            @Param("updatedAt") Instant updatedAt
    );

    @Select("""
            select exists (
                select 1 from portal_publication
                where status = 'published' and (cover_asset_id = #{assetId} or video_asset_id = #{assetId})
                union all
                select 1 from portal_banner
                where enabled and (image_asset_id = #{assetId} or video_asset_id = #{assetId})
                union all
                select 1 from portal_campaign c
                join portal_campaign_slide s on s.campaign_id = c.id
                where c.enabled and (c.expires_at is null or c.expires_at > now())
                  and s.enabled and (s.image_asset_id = #{assetId} or s.video_asset_id = #{assetId})
            )
            """)
    boolean isPublicAsset(@Param("assetId") String assetId);
}
