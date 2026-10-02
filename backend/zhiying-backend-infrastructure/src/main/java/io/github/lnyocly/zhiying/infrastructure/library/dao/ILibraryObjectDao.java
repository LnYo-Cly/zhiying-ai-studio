package io.github.lnyocly.zhiying.infrastructure.library.dao;

import io.github.lnyocly.zhiying.infrastructure.library.dao.po.LibraryObjectPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface ILibraryObjectDao {

    @Select("""
            select content_hash, storage_uri, size_bytes, content_type, status, created_at
            from library_object
            where content_hash = #{contentHash}
            """)
    LibraryObjectPO findByHash(@Param("contentHash") String contentHash);

    @Select("""
            select content_hash, storage_uri, size_bytes, content_type, status, created_at
            from library_object
            where content_hash = #{contentHash}
            for update
            """)
    LibraryObjectPO lockByHash(@Param("contentHash") String contentHash);

    /**
     * 存在且 ready:保留规范 storage_uri(物理对象只有一个)。
     * 存在但 deleting:并发删除已放行物理删,旧 uri 不再可靠——换成本次写入的 uri 复活。
     */
    @Insert("""
            insert into library_object (content_hash, storage_uri, size_bytes, content_type, status, created_at)
            values (#{contentHash}, #{storageUri}, #{sizeBytes}, #{contentType}, 'ready', #{createdAt})
            on conflict (content_hash) do update set
                status = 'ready',
                storage_uri = case when library_object.status = 'deleting'
                                   then excluded.storage_uri
                                   else library_object.storage_uri end,
                size_bytes = case when library_object.status = 'deleting'
                                  then excluded.size_bytes
                                  else library_object.size_bytes end,
                content_type = case when library_object.status = 'deleting'
                                    then excluded.content_type
                                    else library_object.content_type end
            """)
    int upsertEnsureReady(LibraryObjectPO object);

    @Update("""
            update library_object
            set status = 'deleting'
            where content_hash = #{contentHash}
              and status = 'ready'
            """)
    int markDeleting(@Param("contentHash") String contentHash);

    @Delete("""
            delete from library_object
            where content_hash = #{contentHash}
              and storage_uri = #{storageUri}
            """)
    int deleteByHashAndUri(@Param("contentHash") String contentHash, @Param("storageUri") String storageUri);
}
