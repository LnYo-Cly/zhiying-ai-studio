package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * 单个项目的协作房间（P1）：服务器权威的内存态 + seq 定序。
 * 写顺序硬约束：op 先 append op_log 落库、再广播——重连补发才不会出现黑洞。
 * flush 由 {@link CanvasCollabCase} 的调度器触发（防抖 2s），房间只标记脏。
 * 锁层级固定为 {@code flushLock -> stateLock}（绝不反向），避免死锁且让 DB 落库不阻塞实时协作。
 */
final class CollabRoom {

    private static final Logger log = LoggerFactory.getLogger(CollabRoom.class);

    private final String projectId;
    private final ObjectMapper mapper;
    private final CollabOpLogRepository opLog;
    private final Map<String, CollabSession> sessions = new ConcurrentHashMap<>();
    private final ReentrantLock stateLock = new ReentrantLock();
    private final ReentrantLock flushLock = new ReentrantLock();

    /** 服务器单调递增权威序号；与 op_log 已落库的最大 seq 一致。 */
    private long seq;
    private ObjectNode document;
    private long lastFlushedSeq;
    /** 内存文档基线对应的行 revision；flush 的 CAS 守卫依据。 */
    private volatile long revision;
    private String lastActorId;
    private volatile boolean dirty;

    private CollabRoom(String projectId, ObjectMapper mapper, CollabOpLogRepository opLog) {
        this.projectId = projectId;
        this.mapper = mapper;
        this.opLog = opLog;
        this.document = mapper.createObjectNode();
    }

    String projectId() {
        return projectId;
    }

    int sessionCount() {
        return sessions.size();
    }

    boolean isDirty() {
        return dirty;
    }

    long revision() {
        return revision;
    }

    String documentJson() {
        stateLock.lock();
        try {
            return document.toString();
        } finally {
            stateLock.unlock();
        }
    }

    /** 注册会话并返回首包快照 JSON（纯内存、无 I/O，可安全在房间注册表 compute 内原子调用）。 */
    String registerSession(CollabSession session) {
        stateLock.lock();
        try {
            sessions.put(session.sessionId(), session);
            return snapshotMessage();
        } finally {
            stateLock.unlock();
        }
    }

    void leave(String sessionId) {
        stateLock.lock();
        try {
            sessions.remove(sessionId);
        } finally {
            stateLock.unlock();
        }
    }

    /** 入房/重连首包：全量快照（拆 workflow/worldbook 两字段，与 PUT 通道 shape 一致）。 */
    private String snapshotMessage() {
        ObjectNode envelope = mapper.createObjectNode();
        envelope.put("type", "snapshot");
        envelope.put("seq", seq);
        envelope.set("workflow", document.path("workflow").deepCopy());
        envelope.set("worldbook", document.path("worldbook").deepCopy());
        return envelope.toString();
    }

    /**
     * 处理一批 op：validate（O(op) 只读校验——P1-5 千节点实测 deepCopy 预演
     * 是吞吐瓶颈，18 op/s→目标 50+，按 ponytail 预留的升级路径拆两段）→
     * 落库（分配 seq）→应用→广播→ack。落库先于广播：崩溃一致性硬约束。
     * 全批校验通过后 apply 是确定性的，不会中途失败污染权威态。
     */
    void handleOps(CollabSession from, long clientSeq, List<JsonNode> ops) {
        if (ops == null || ops.isEmpty()) {
            return;
        }
        stateLock.lock();
        try {
            for (int i = 0; i < ops.size(); i++) {
                CollabOpApplier.validate(document, ops.get(i), i);
            }
            List<String> opJsons = new ArrayList<>(ops.size());
            for (JsonNode op : ops) {
                opJsons.add(op.toString());
            }
            opLog.appendBatch(projectId, seq, from.actorId(), opJsons);
            for (int i = 0; i < ops.size(); i++) {
                CollabOpApplier.apply(document, ops.get(i), i);
            }
            seq += ops.size();
            lastActorId = from.actorId();
            dirty = true;
            // 按连接排除发送者（与 presence 同规则）：发送者已本地乐观应用，靠下方 ack 拿 seq。
            // 不能用 actorId 排除——同一用户的另一个标签页/设备必须收到，否则多标签页不同步。
            broadcastExcept(opsEnvelope(from.actorId(), ops), from.sessionId());
            ObjectNode ack = mapper.createObjectNode();
            ack.put("type", "ack");
            ack.put("clientSeq", clientSeq);
            ack.put("seq", seq);
            from.send(ack.toString());
        } finally {
            stateLock.unlock();
        }
    }

    /**
     * 服务端发起的 op 批（P9 MCP 受控写面）：与 {@link #handleOps} 走同一条
     * validate → op_log 落库 → apply → seq 推进 → 广播 管道，只是没有 from 会话与 ack。
     * 返回应用后的权威 seq。校验失败抛 {@link CollabOpRejectedException}，不落库不广播。
     */
    long applyServerOps(String actorId, List<JsonNode> ops) {
        stateLock.lock();
        try {
            if (ops == null || ops.isEmpty()) {
                return seq;
            }
            for (int i = 0; i < ops.size(); i++) {
                CollabOpApplier.validate(document, ops.get(i), i);
            }
            List<String> opJsons = new ArrayList<>(ops.size());
            for (JsonNode op : ops) {
                opJsons.add(op.toString());
            }
            opLog.appendBatch(projectId, seq, actorId, opJsons);
            for (int i = 0; i < ops.size(); i++) {
                CollabOpApplier.apply(document, ops.get(i), i);
            }
            seq += ops.size();
            lastActorId = actorId;
            dirty = true;
            broadcast(opsEnvelope(actorId, ops));
            return seq;
        } finally {
            stateLock.unlock();
        }
    }

    private String opsEnvelope(String actorId, List<JsonNode> ops) {
        ObjectNode envelope = mapper.createObjectNode();
        envelope.put("type", "ops");
        envelope.put("seq", seq);
        envelope.put("actorId", actorId);
        envelope.put("ts", System.currentTimeMillis());
        envelope.set("ops", mapper.valueToTree(ops));
        return envelope.toString();
    }

    /** 断线重连补发：按 seq 区间回放 op_log；房间尚无该区间（过期截断）返回 false 让调用方回快照。 */
    boolean replaySince(CollabSession session, long lastSeq) {
        stateLock.lock();
        try {
            if (lastSeq >= seq) {
                return true;
            }
            if (lastSeq < lastFlushedSeq - 1) {
                return false; // 超过日志保留基线，回快照
            }
            List<CollabOpLogRepository.OpLogEntry> entries = opLog.listSince(projectId, lastSeq, Integer.MAX_VALUE);
            for (CollabOpLogRepository.OpLogEntry entry : entries) {
                session.send(opsMessage(entry.actorId(), entry.seq(), singletonList(entry.opJson())));
            }
            return true;
        } finally {
            stateLock.unlock();
        }
    }

    /** 房间重建：document 基线 + log 尾部重放（崩溃/驱逐后拉起）。 */
    static CollabRoom load(String projectId, ObjectMapper mapper,
                           ProjectWorkspaceRepository workspaces, CollabOpLogRepository opLog) {
        CollabRoom room = new CollabRoom(projectId, mapper, opLog);
        room.rebuild(workspaces.findSnapshot(projectId));
        return room;
    }

    /**
     * 以最新行快照为基线重建内存态，并重放未落库的 op-log 尾部（与 {@link #load} 同一重放语义）。
     * 并发冲突后由 flush 路径调用：内存里已 apply 的 op 都已落 op_log（append 先于 apply），
     * 重放即可无损恢复；重放出的尾部仍是脏的，需要再次 flush。
     */
    void rebuild(ProjectWorkspaceRepository.WorkspaceSnapshot snapshot) {
        stateLock.lock();
        try {
            ObjectNode rebuilt;
            long baseSeq;
            long flushedSeq;
            long rowRevision;
            if (snapshot == null) {
                rebuilt = mapper.createObjectNode();
                baseSeq = 0;
                flushedSeq = 0;
                rowRevision = 0;
            } else {
                try {
                    rebuilt = (ObjectNode) mapper.readTree(snapshot.documentJson());
                } catch (IOException exception) {
                    throw new IllegalStateException("workspace document corrupt: " + projectId, exception);
                }
                baseSeq = snapshot.lastAppliedSeq();
                flushedSeq = snapshot.lastAppliedSeq();
                rowRevision = snapshot.revision();
            }
            ensureEnvelope(rebuilt, projectId);
            List<CollabOpLogRepository.OpLogEntry> tail = opLog.listSince(projectId, flushedSeq, Integer.MAX_VALUE);
            for (CollabOpLogRepository.OpLogEntry entry : tail) {
                try {
                    CollabOpApplier.apply(rebuilt, mapper.readTree(entry.opJson()), 0);
                } catch (Exception exception) {
                    log.warn("collab room {} skip unapplicable log entry seq={}", projectId, entry.seq());
                }
                baseSeq = Math.max(baseSeq, entry.seq());
            }
            this.document = rebuilt;
            this.seq = baseSeq;
            this.lastFlushedSeq = flushedSeq;
            this.revision = rowRevision;
            this.dirty = baseSeq > flushedSeq;
        } finally {
            stateLock.unlock();
        }
    }

    /**
     * 每房间串行化的受 revision 守卫 flush（含一次并发冲突重载重试）：
     * - {@code flushLock} 保证定时防抖、leave、驱逐、MCP 写不会并发撞 revision 或交错 rebuild；
     * - PostgreSQL {@code flushDocument} / {@code findSnapshot} 均在 {@code stateLock} 外执行，
     *   落库期间不阻塞实时 {@link #handleOps} / {@link #registerSession} / {@link #documentJson}；
     * - 落库期间若新 op 推进了 {@code seq}，脏标记保持 true 并返回 false，确保新 op 不会被误判为已落库。
     */
    boolean flush(ProjectWorkspaceRepository workspaces) throws Exception {
        flushLock.lock();
        try {
            if (!dirty) {
                return true;
            }
            if (flushSnapshotOnce(workspaces)) {
                return !dirty;
            }
            // 行 revision 已被并发写者（REST PUT / 其他实例 flush）推进：按 load 同一语义重载
            // （最新行 + 未落库 op 重放）后重试一次；仍冲突则保持脏，等下次 flush。
            rebuild(workspaces.findSnapshot(projectId));
            if (!dirty) {
                return true; // 并发写者已把同一批 op 落库：重载后无未落库 op
            }
            if (flushSnapshotOnce(workspaces)) {
                return !dirty;
            }
            log.warn("collab flush for {} still conflicting; room stays dirty at revision {}",
                    projectId, revision);
            return false;
        } finally {
            flushLock.unlock();
        }
    }

    private boolean flushSnapshotOnce(ProjectWorkspaceRepository workspaces) throws Exception {
        long flushSeq;
        long expectedRevision;
        String serialized;
        String actor;
        stateLock.lock();
        try {
            if (!dirty) {
                return true;
            }
            flushSeq = this.seq;
            expectedRevision = this.revision;
            serialized = mapper.writeValueAsString(this.document);
            actor = this.lastActorId;
        } finally {
            stateLock.unlock();
        }

        int rows = workspaces.flushDocument(projectId, expectedRevision, serialized,
                flushSeq, Instant.now(), actor);
        if (rows != 1) {
            return false;
        }

        stateLock.lock();
        try {
            this.lastFlushedSeq = Math.max(this.lastFlushedSeq, flushSeq);
            this.revision = expectedRevision + 1;
            this.dirty = this.seq > this.lastFlushedSeq;
            return true;
        } finally {
            stateLock.unlock();
        }
    }

    /**
     * 房间文档必须始终携带 REST 契约 envelope：flush 直写 document_json，
     * 缺 envelope 的行会让 GET /workspace 永久 500（workspace_corrupt）。
     * meta 由行 project_id 派生而非用户数据，无条件覆盖；同时修复本 bug
     * 已写入的存量裸行（load 补齐后下次 flush 即自愈）。
     */
    private static void ensureEnvelope(ObjectNode document, String projectId) {
        document.put("schemaVersion", "workspace-document.v1");
        ensureProjectDocument(document, "workflow", projectId);
        ensureProjectDocument(document, "worldbook", projectId);
    }

    private static void ensureProjectDocument(ObjectNode document, String key, String projectId) {
        JsonNode child = document.path(key);
        ObjectNode node = child.isObject() ? (ObjectNode) child : document.putObject(key);
        node.put("schemaVersion", 1);
        node.put("projectId", projectId);
        // F-FE-5：冷启动房间的文档必须携带前端类型的必填字段（数组至少为空数组），
        // 否则 join 快照直接发 {schemaVersion, projectId} 残缺文档，前端 migrate 崩页。
        if ("workflow".equals(key)) {
            ensureArray(node, "nodes");
            ensureArray(node, "edges");
            ensureText(node, "title");
            ensureText(node, "prompt");
        } else {
            ensureArray(node, "entries");
            ensureArray(node, "hardRules");
            ensureText(node, "tone");
            ensureText(node, "style");
        }
        if (!node.path("updatedAt").isTextual()) {
            node.put("updatedAt", Instant.now().toString());
        }
    }

    private static void ensureArray(ObjectNode node, String field) {
        if (!node.path(field).isArray()) {
            node.putArray(field);
        }
    }

    private static void ensureText(ObjectNode node, String field) {
        if (!node.path(field).isTextual()) {
            node.put(field, "");
        }
    }

    /** 一次性事件广播（P1-5 Finalizer 回写）：不落 op_log、不参与重放——收不到就回落轮询。 */
    void broadcastEvent(String json) {
        broadcast(json);
    }

    /** presence 纯转发（不落库不重放）：awareness 语义（超时移除/断开 removal）由客户端实现。 */
    void broadcastPresence(CollabSession from, JsonNode state) {
        ObjectNode envelope = mapper.createObjectNode();
        envelope.put("type", "presence");
        envelope.put("actorId", from.actorId());
        envelope.set("state", state);
        broadcastExcept(envelope.toString(), from.sessionId());
    }

    private void broadcastExcept(String json, String exceptSessionId) {
        for (CollabSession session : sessions.values()) {
            if (session.sessionId().equals(exceptSessionId)) {
                continue;
            }
            try {
                session.send(json);
            } catch (Exception exception) {
                log.debug("collab presence to {} failed", session.sessionId(), exception);
            }
        }
    }

    private void broadcast(String json) {
        for (CollabSession session : sessions.values()) {
            try {
                session.send(json);
            } catch (Exception exception) {
                log.debug("collab broadcast to {} failed", session.sessionId(), exception);
            }
        }
    }

    private String opsMessage(String actorId, long seq, List<String> opJsons) {
        ObjectNode envelope = mapper.createObjectNode();
        envelope.put("type", "ops");
        envelope.put("seq", seq);
        envelope.put("actorId", actorId);
        envelope.put("ts", System.currentTimeMillis());
        var array = envelope.putArray("ops");
        for (String opJson : opJsons) {
            try {
                array.add(mapper.readTree(opJson));
            } catch (IOException exception) {
                log.warn("collab replay skip malformed op in room {}", projectId);
            }
        }
        return envelope.toString();
    }

    private static List<String> singletonList(String value) {
        List<String> list = new ArrayList<>(1);
        list.add(value);
        return list;
    }
}
