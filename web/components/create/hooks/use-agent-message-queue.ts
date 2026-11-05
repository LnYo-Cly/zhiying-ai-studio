"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentQueuedMessage } from "@/components/agent/agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";

type Args = {
  /** 无运行、无待审批、无生成等待、无问卷时才算空闲。 */
  idle: boolean;
  submit: (text: string, attachments?: AgentSendAttachment[]) => unknown;
};

/**
 * 运行中提交的消息先排队，空闲后按 FIFO 每次只发一条。
 * 发出一条后要先看到宿主离开空闲（本轮开始）再回到空闲（本轮结束），才发下一条——
 * 不依赖 submit 同步翻转 busy，也挡住同一帧里的连发。
 */
export function useAgentMessageQueue({ idle, submit }: Args) {
  const [queued, setQueued] = useState<AgentQueuedMessage[]>([]);
  const seqRef = useRef(0);
  const awaitingRunRef = useRef(false);

  useEffect(() => {
    if (!idle) { awaitingRunRef.current = false; return; }
    if (awaitingRunRef.current || !queued.length) return;
    awaitingRunRef.current = true;
    const [next, ...rest] = queued;
    setQueued(rest);
    // submit 结束（成功时本轮已起跑、idle 已为 false；失败时宿主仍空闲）后解除等待并重跑本 effect，
    // 失败也不会把队列卡死。
    const release = () => {
      awaitingRunRef.current = false;
      setQueued((current) => current.slice());
    };
    void Promise.resolve(submit(next.text, next.attachments)).then(release, release);
  }, [idle, queued]);

  function enqueueOrSubmit(text: string, attachments?: AgentSendAttachment[]) {
    if (idle && !queued.length && !awaitingRunRef.current) {
      void submit(text, attachments);
      return;
    }
    seqRef.current += 1;
    setQueued((current) => [...current, { id: `queued_${seqRef.current}`, text, attachments }]);
  }

  function removeQueued(id: string) {
    setQueued((current) => current.filter((item) => item.id !== id));
  }

  return { queuedMessages: queued, enqueueOrSubmit, removeQueued };
}
