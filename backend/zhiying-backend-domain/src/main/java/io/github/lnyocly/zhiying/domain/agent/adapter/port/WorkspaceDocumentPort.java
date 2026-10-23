package io.github.lnyocly.zhiying.domain.agent.adapter.port;

import java.util.Optional;

/**
 * Agent 读工具的画布权威态来源：当前文档 JSON（{@code {schemaVersion, workflow, worldbook}}），
 * 含协作房间里尚未 flush 的 op。项目不存在或 userId 不是成员时为空——调用方不得区分两者。
 */
public interface WorkspaceDocumentPort {
    Optional<Document> readDocument(String projectId, String userId);

    /** {@code json} 为 null：成员可见，但项目还没有任何已保存的画布（无行快照、无房间、无 op）。 */
    record Document(String json) {
        public static final Document UNSAVED = new Document(null);

        public boolean saved() {
            return json != null;
        }
    }
}
