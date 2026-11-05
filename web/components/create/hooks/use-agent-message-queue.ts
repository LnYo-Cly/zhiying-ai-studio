"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentQueuedMessage } from "@/components/agent/agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";

type Args = {
  /** 无运行、无待审批、无生成等待、无问卷时才算空闲。 */
  idle: boolean;
  /** 返回 false 表示这条没发出去（后端不可用、被拒等）。 */
  submit: (text: string, attachments?: AgentSendAttachment[]) => Promise<boolean>;
  /** 当前会话 id：从一个会话换走（切换/新建/归档当前）时清空队列，排队消息不跟到别的会话。 */
  sessionKey?: string | null;
};

/**
 * 运行中提交的消息先排队，空闲后按 FIFO 每次只发一条。
 * 发出一条后要先看到宿主离开空闲（本轮开始）再回到空闲（本轮结束），才发下一条——
 * 不依赖 submit 同步翻转 busy，也挡住同一帧里的连发。
 * 出队的那条发送失败即暂停队列：后端挂了时不把剩余消息逐条打到失败的后端上，由用户点「继续」恢复。
 */
export function useAgentMessageQueue({ idle, submit, sessionKey = null }: Args) {
  const [queued, setQueued] = useState<AgentQueuedMessage[]>([]);
  const [paused, setPaused] = useState(false);
  const seqRef = useRef(0);
  const awaitingRunRef = useRef(false);
  // 出队那条的 submit 尚未返回：失败时宿主会 busy→空闲闪一下，结果出来前不能据此发下一条。
  const inFlightRef = useRef(false);
  const sessionKeyRef = useRef(sessionKey);

  useEffect(() => {
    // 会话切换与出队放在同一个 effect：切换和空闲常在同一帧到来，分两个 effect 时出队会拿旧闭包里的队列发到新会话。
    // null→id 是首条消息建出同一个会话，不清；只有离开一个已有会话才清。
    const previous = sessionKeyRef.current;
    sessionKeyRef.current = sessionKey;
    if (previous !== null && previous !== sessionKey) {
      awaitingRunRef.current = false;
      setQueued([]);
      setPaused(false);
      return;
    }
    if (!idle) { awaitingRunRef.current = false; return; }
    if (paused || inFlightRef.current || awaitingRunRef.current || !queued.length) return;
    awaitingRunRef.current = true;
    inFlightRef.current = true;
    const [next, ...rest] = queued;
    setQueued(rest);
    const sentFor = sessionKey;
    const settle = (ok: boolean) => {
      inFlightRef.current = false;
      // 结果回来时已换了会话：旧会话的失败不该暂停新会话的队列。
      if (sessionKeyRef.current !== sentFor) return;
      if (!ok) setPaused(true);
      else setQueued((current) => current.slice());
    };
    void submit(next.text, next.attachments).then(settle, () => settle(false));
  }, [idle, queued, paused, sessionKey]);

  function enqueueOrSubmit(text: string, attachments?: AgentSendAttachment[]) {
    if (idle && !queued.length && !inFlightRef.current) {
      // 队列已空：用户直接发送即重新开始，清掉上一次失败留下的暂停。
      awaitingRunRef.current = false;
      setPaused(false);
      void submit(text, attachments);
      return;
    }
    seqRef.current += 1;
    setQueued((current) => [...current, { id: `queued_${seqRef.current}`, text, attachments }]);
  }

  function removeQueued(id: string) {
    setQueued((current) => current.filter((item) => item.id !== id));
  }

  /** 失败暂停后由用户恢复；同时解除等待，空闲时立即发下一条。 */
  function resumeQueue() {
    awaitingRunRef.current = false;
    setPaused(false);
  }

  return { queuedMessages: queued, queuePaused: paused, enqueueOrSubmit, removeQueued, resumeQueue };
}
