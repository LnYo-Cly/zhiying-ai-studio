"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { listNotifications, type AppNotification } from "@/lib/zhiying/notifications-api";

/**
 * 通知即时提醒（E2）：30s 轮询 + 窗口 focus 刷新；首屏只建立已知 id 基线，
 * 之后新出现的未读通知才弹 toast；生成完成通知在后台时派发全局事件供标题计数。
 */

/** 完成提示音偏好键（"1" 开 / "0" 关，默认关）。 */
export const COMPLETION_SOUND_PREF_KEY = "zhiying.pref.completionSound";

const POLL_INTERVAL_MS = 30_000;

/** 已知 id 为 null（首屏）时只建立基线，返回空；之后返回新出现且未读的通知。 */
export function pickFreshUnread(knownIds: Set<string> | null, items: AppNotification[]): AppNotification[] {
  if (!knownIds) return [];
  return items.filter((item) => !item.read && !knownIds.has(item.id));
}

function completionSoundEnabled(): boolean {
  return window.localStorage.getItem(COMPLETION_SOUND_PREF_KEY) === "1";
}

/** Web Audio 双音轻提示（880Hz → 1320Hz，各 0.12s）；无 AudioContext 时静默。 */
function playCompletionChime() {
  try {
    const AudioContextCtor = window.AudioContext
      ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    const context = new AudioContextCtor();
    const startAt = context.currentTime;
    [880, 1320].forEach((frequency, index) => {
      const start = startAt + index * 0.12;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.12);
    });
    window.setTimeout(() => { void context.close().catch(() => undefined); }, 400);
  } catch {
    // 浏览器禁音频或测试环境未实现 AudioContext：静默降级，不影响提醒 UI。
  }
}

function alertNotification(item: AppNotification) {
  toast.add({ title: item.title, description: item.body || undefined, type: "info" });
  if (item.type !== "generation_succeeded") return;
  if (completionSoundEnabled()) playCompletionChime();
  if (document.hidden) window.dispatchEvent(new CustomEvent("zhiying:bg-generation-completed"));
}

export function useNotificationAlerts(): { items: AppNotification[] | null; reload: () => void } {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const knownIds = useRef<Set<string> | null>(null);

  const reload = useCallback(() => {
    listNotifications().then((next) => {
      const fresh = pickFreshUnread(knownIds.current, next);
      knownIds.current = new Set(next.map((item) => item.id));
      setItems(next);
      fresh.forEach(alertNotification);
    }).catch(() => setItems(null));
  }, []);

  useEffect(() => {
    reload();
    const timer = window.setInterval(reload, POLL_INTERVAL_MS);
    window.addEventListener("focus", reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);

  return { items, reload };
}
