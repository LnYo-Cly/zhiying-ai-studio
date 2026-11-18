"use client";

import { useEffect, useRef, useState } from "react";

const APP_NAME = "知影";
const FALLBACK_PROJECT_TITLE = "未命名工作区";

/** 画布标签页标题（E2）：项目名常驻；后台生成完成时累计到 `(n) 标题`，回到前台清零。 */
export function useCanvasDocumentTitle(projectTitle: string): void {
  const [backgroundCount, setBackgroundCount] = useState(0);
  const backgroundCountRef = useRef(0);
  const originalTitleRef = useRef("");

  useEffect(() => {
    originalTitleRef.current = document.title;
    return () => { document.title = originalTitleRef.current; };
  }, []);

  const title = `${projectTitle.trim() || FALLBACK_PROJECT_TITLE} · ${APP_NAME}`;

  useEffect(() => {
    document.title = backgroundCount > 0 ? `(${backgroundCount}) ${title}` : title;
  }, [backgroundCount, title]);

  useEffect(() => {
    const handleBackgroundCompleted = () => {
      if (!document.hidden) return;
      backgroundCountRef.current += 1;
      setBackgroundCount(backgroundCountRef.current);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) return;
      backgroundCountRef.current = 0;
      setBackgroundCount(0);
    };
    window.addEventListener("zhiying:bg-generation-completed", handleBackgroundCompleted);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("zhiying:bg-generation-completed", handleBackgroundCompleted);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);
}
