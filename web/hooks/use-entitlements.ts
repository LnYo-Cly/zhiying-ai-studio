"use client";

import { useEffect, useState } from "react";

import { fetchEntitlements, isEntitled, type EntitlementFlags } from "@/lib/zhiying/entitlements";

/**
 * 当前登录用户 entitlement 旗标（entitlements-v1）。
 * resolved=false 表示尚未取到结果（加载中或请求失败）——消费侧按「不额外封锁」
 * 处理以保持现状 UX；真正的拒绝由后端写端点 entitlement_denied 兜底。
 */
export function useEntitlements() {
  const [flags, setFlags] = useState<EntitlementFlags | null>(null);

  useEffect(() => {
    let live = true;
    fetchEntitlements()
      .then((response) => {
        if (live) setFlags(response?.entitlements ?? {});
      })
      .catch(() => {
        // 拉取失败保持未解析：不隐藏既有入口，后端写校验仍兜底拒绝。
      });
    return () => {
      live = false;
    };
  }, []);

  return {
    flags,
    resolved: flags !== null,
    enabled: (key: string) => isEntitled(flags, key),
  };
}
