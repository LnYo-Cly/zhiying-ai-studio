"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { UserSummaryRow } from "@/lib/zhiying/admin/client";

// ponytail: admin is always dark-scoped; recharts needs concrete colors (CSS vars don't
// resolve in SVG fill/stroke attributes), so these mirror the dark --foreground/--muted-foreground.
const FG = "oklch(0.974 0 0)";
const MUTED = "oklch(0.708 0 0)";

type Point = { date: string; count: number };

/** Daily NEW-user count over the last 30 days (from createdAt). */
function buildDailyNew(users: UserSummaryRow[]): Point[] {
  const today = new Date();
  const byDay = new Map<string, number>();
  for (const u of users) {
    if (!u.createdAt) continue;
    const key = u.createdAt.slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  const points: Point[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    points.push({ date: key, count: byDay.get(key) ?? 0 });
  }
  return points;
}

export function NewUsersChart({ users }: { users: UserSummaryRow[] }) {
  const data = useMemo(() => buildDailyNew(users), [users]);
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="new-users-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={FG} stopOpacity={0.28} />
              <stop offset="100%" stopColor={FG} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="oklch(1 0 0 / 0.06)" />
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => d.slice(5)}
            tick={{ fontSize: 11, fill: MUTED }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            width={28}
            tick={{ fontSize: 11, fill: MUTED }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 12,
              color: "var(--foreground)",
            }}
            labelFormatter={(d) => `${d} 新增`}
            formatter={(v) => [`${Number(v)} 人`, "新增用户"]}
          />
          <Area
            type="monotone"
            dataKey="count"
            stroke={FG}
            strokeWidth={2}
            fill="url(#new-users-fill)"
            dot={false}
            activeDot={{ r: 4, fill: FG }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
