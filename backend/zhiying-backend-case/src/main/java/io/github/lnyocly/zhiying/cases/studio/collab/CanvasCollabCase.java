package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * 画布实时协作门面（P1）：房间注册表 + flush 调度 + 空房驱逐。
 * 单实例内存房间（多实例扩展路径：Redis pub/sub 转发信封，roomId+seq 已随消息自洽）。
 * ponytail: 单进程房间注册表；实例扩容时按 projectId 哈希亲和 + 租约锁（tldraw Room Owner 模式）。
 */
@Service
public class CanvasCollabCase {

    private static final Logger log = LoggerFactory.getLogger(CanvasCollabCase.class);

    /** flush 防抖：op 后静默该时长再落 document_json（log 已实时落库，flush 丢了可重放）。 */
    private static final long FLUSH_DELAY_MS = 2_000;
    /** 空房驱逐：最后连接离开后保留该时长（换页/刷新的瞬时抖动不重建）。 */
    private static final long EVICT_DELAY_MS = 5 * 60_000;

    private final ProjectWorkspaceRepository workspaces;
    private final CollabOpLogRepository opLog;
    private final ProjectRepository projects;
    private final CurrentUserPort currentUser;
    private final ObjectMapper mapper;
    private final long flushDelayMs;
    private final Map<String, CollabRoom> rooms = new ConcurrentHashMap<>();
    private final Map<String, ScheduledFuture<?>> flushTasks = new ConcurrentHashMap<>();
    private final Map<String, ScheduledFuture<?>> evictTasks = new ConcurrentHashMap<>();
    private final ScheduledExecutorService scheduler =
            Executors.newSingleThreadScheduledExecutor(runnable -> {
                Thread thread = new Thread(runnable, "canvas-collab");
                thread.setDaemon(true);
                return thread;
            });

    public CanvasCollabCase(ProjectWorkspaceRepository workspaces,
                            CollabOpLogRepository opLog,
                            ProjectRepository projects,
                            CurrentUserPort currentUser,
                            ObjectMapper mapper,
                            @Value("${zhiying.collab.flush-delay-ms:" + FLUSH_DELAY_MS + "}") long flushDelayMs) {
        this.workspaces = workspaces;
        this.opLog = opLog;
        this.projects = projects;
        this.currentUser = currentUser;
        this.mapper = mapper;
        this.flushDelayMs = Math.max(200, flushDelayMs);
    }

    /** 连接建立：校验 editor+ 角色后入房（首包 snapshot 由房间直接发给该 session）。 */
    public void join(String projectId, CollabSession session) {
        checkJoinAllowed(projectId, session.actorId());
        CollabRoom room = rooms.compute(projectId, (id, existing) ->
                existing != null ? existing : CollabRoom.load(id, mapper, workspaces, opLog));
        cancelEviction(projectId);
        room.join(session);
    }

    /** 握手期校验（trigger 复用）：不可见或 viewer 拒绝。 */
    public boolean canJoin(String projectId, String actorId) {
        try {
            checkJoinAllowed(projectId, actorId);
            return true;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private void checkJoinAllowed(String projectId, String actorId) {
        String role = projects.findRole(projectId, actorId);
        if (role == null) {
            throw new IllegalArgumentException("project not visible");
        }
        if (ProjectRepository.ROLE_VIEWER.equals(role)) {
            throw new IllegalArgumentException("viewer cannot join collab room");
        }
    }

    public void handleOps(String projectId, CollabSession session, long clientSeq, List<JsonNode> ops) {
        CollabRoom room = rooms.get(projectId);
        if (room == null) {
            session.send(rejected("room_closed", "房间已关闭，请重新连接"));
            return;
        }
        try {
            room.handleOps(session, clientSeq, ops);
            scheduleFlush(projectId, room);
        } catch (CollabOpRejectedException exception) {
            session.send(rejected("op_rejected",
                    "第 " + (exception.opIndex() + 1) + " 个操作被拒绝：" + exception.getMessage()));
        } catch (org.springframework.dao.DuplicateKeyException exception) {
            // 单实例不该发生（房间持 seq 单调）；出现即外部写入，重建房间并让客户端重新同步
            log.error("collab seq conflict on {}, rebuilding room", projectId, exception);
            rooms.remove(projectId);
            session.send(rejected("seq_conflict", "版本序列冲突，请重新连接"));
        }
    }

    /**
     * 服务端 op 通道（P9 MCP 受控写面）：actor 取当前登录用户（不信任客户端传入的 userId），
     * editor 门槛与 WS join 一致但按 REST 语义抛 {@link ApiProblem}（404/403）。
     * 之后与 {@link #handleOps} 完全同一条 validate→op_log→apply→广播→flush 持久化语义，
     * 不旁路协作写路径。无在线会话时房间只是写管道：立即落 document 并驱逐，不留游离脏房间。
     * 返回应用后的权威 seq；op 非法抛 {@link CollabOpRejectedException}。
     */
    public long applyServerOps(String projectId, List<JsonNode> ops) {
        String actorId = currentUser.userId();
        String role = projects.findRole(projectId, actorId);
        if (role == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问", false);
        }
        if (ProjectRepository.ROLE_VIEWER.equals(role)) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "project_forbidden", "当前角色为只读，无权执行此操作", false);
        }
        CollabRoom room = rooms.compute(projectId, (id, existing) ->
                existing != null ? existing : CollabRoom.load(id, mapper, workspaces, opLog));
        cancelEviction(projectId);
        long seq;
        try {
            seq = room.applyServerOps(actorId, ops);
        } catch (RuntimeException exception) {
            if (room.sessionCount() == 0) {
                rooms.remove(projectId, room);
            }
            throw exception;
        }
        if (room.sessionCount() == 0) {
            flushNow(projectId, room);
            rooms.remove(projectId, room);
        } else {
            scheduleFlush(projectId, room);
        }
        return seq;
    }

    /** 断线重连：能按区间补发则补发，否则回全量 snapshot。 */
    public void handleSync(String projectId, CollabSession session, long lastSeq) {
        CollabRoom room = rooms.get(projectId);
        if (room == null || !room.replaySince(session, lastSeq)) {
            if (room == null) {
                room = rooms.computeIfAbsent(projectId, id -> CollabRoom.load(id, mapper, workspaces, opLog));
            }
            room.join(session);
        }
    }

    /** 生成终态事件（P1-5）：Finalizer 回调 → 房间全员即时推送，客户端停轮询精确拉终态。 */
    public void notifyGenerationDone(String projectId, String submissionId, String status) {
        CollabRoom room = rooms.get(projectId);
        if (room == null) {
            return; // 房间不在（无人在线）：轮询兜底，无需推送
        }
        room.broadcastEvent("{\"type\":\"gen-done\",\"submissionId\":\"" + submissionId
                + "\",\"status\":\"" + status + "\"}");
    }

    public void handlePresence(String projectId, CollabSession session, JsonNode state) {
        CollabRoom room = rooms.get(projectId);
        if (room != null) {
            room.broadcastPresence(session, state);
        }
    }

    public void leave(String projectId, String sessionId) {
        CollabRoom room = rooms.get(projectId);
        if (room == null) {
            return;
        }
        room.leave(sessionId);
        if (room.sessionCount() == 0) {
            flushNow(projectId, room);
            evictTasks.compute(projectId, (id, existing) -> {
                if (existing != null) {
                    existing.cancel(false);
                }
                return scheduler.schedule(() -> {
                    CollabRoom current = rooms.get(id);
                    if (current != null && current.sessionCount() == 0) {
                        flushNow(id, current);
                        rooms.remove(id);
                        log.debug("collab room {} evicted after idle", id);
                    }
                }, EVICT_DELAY_MS, TimeUnit.MILLISECONDS);
            });
        }
    }

    /** 定期清空中的 flush 调度（防抖合并）。 */
    private void scheduleFlush(String projectId, CollabRoom room) {
        flushTasks.compute(projectId, (id, existing) -> {
            if (existing != null) {
                existing.cancel(false);
            }
            return scheduler.schedule(() -> flushNow(id, room), flushDelayMs, TimeUnit.MILLISECONDS);
        });
    }

    private void flushNow(String projectId, CollabRoom room) {
        ScheduledFuture<?> task = flushTasks.remove(projectId);
        if (task != null) {
            task.cancel(false);
        }
        try {
            long seq = room.seq();
            workspaces.flushDocument(projectId, mapper.writeValueAsString(room.document()), seq,
                    Instant.now(), room.lastActorId());
            room.markFlushed(seq);
        } catch (Exception exception) {
            // log 已落库，下次 flush 或房间重建时重放补齐
            log.warn("collab flush failed for {}", projectId, exception);
        }
    }

    private void cancelEviction(String projectId) {
        ScheduledFuture<?> task = evictTasks.remove(projectId);
        if (task != null) {
            task.cancel(false);
        }
    }

    private String rejected(String code, String message) {
        return "{\"type\":\"rejected\",\"code\":\"" + code + "\",\"message\":\"" + message + "\"}";
    }
}
