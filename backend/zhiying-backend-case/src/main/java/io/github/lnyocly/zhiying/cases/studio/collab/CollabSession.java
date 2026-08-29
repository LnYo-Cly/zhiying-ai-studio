package io.github.lnyocly.zhiying.cases.studio.collab;

/** 协作房间内的一个连接（trigger 层的 WebSocket 适配器实现此接口）。 */
public interface CollabSession {

    String sessionId();

    String actorId();

    void send(String json);
}
