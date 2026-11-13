package io.github.lnyocly.zhiying.domain.agent.adapter.port;

/**
 * 宿主端口：成功回合之后的项目记忆抽取投递（Y3-PR3 / G6，设计 §4.2）。
 *
 * <p>投递必须是非阻塞的：抽取要调一次模型，放在回合内会拉长 SSE 与扣费链路；
 * 失败最坏只是「这轮没记住」。因此实现方负责线程池与「失败只记日志」。
 *
 * <p>输入只含本轮 user 文本、assistant 最终文本与工具调用摘要——<b>不含 reasoning 原文</b>
 * （思维链不是记忆，§4.2）。租户边界（projectId/userId）由回合上下文注入，不接受模型入参。
 */
public interface AgentProjectMemoryExtractionPort {

    /** 异步投递；本方法不抛异常，也不阻塞调用线程。 */
    void submit(Request request);

    record Request(String userId,
                   String projectId,
                   String workspaceId,
                   String sessionId,
                   String runId,
                   /** 会话同模型：抽取默认复用它；配置了抽取模型时改走目录内模型（与 PR2 同一 route 解析）。 */
                   String providerId,
                   String modelId,
                   String protocol,
                   String userText,
                   String assistantText,
                   /** 本轮工具调用摘要（name + 成败），不含工具输出原文。 */
                   String toolSummary) {
    }
}
