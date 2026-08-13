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
// resolve in SVG fill/stroke attributes), so these mirror the dark --foreground/--muted-foreground
// tokens. Tooltip contentStyle uses var() (inline style resolves it).
const FG = "oklch(0.974 0 0)";
const MUTED = "oklch(0.708 0 0)";

type Point = { date: string; total: number };

function buildCumulative(users: UserSummaryRow[]): Point[] {
  const withDate = users.filter((u) => u.createdAt);
  if (withDate.length === 0) return [];
  const byDay = new Map<string, number>();
  for (const u of withDate) {
    const key = u.createdAt!.slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  const sorted = [...withDate].sort((a, b) =>
    a.createdAt!.localeCompare(b.createdAt!),
  );
  const start = new Date(sorted[0].createdAt!.slice(0, 10) + "T00:00:00Z");
  const today = new Date();
  const points: Point[] = [];
  let cum = 0;
  for (const d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    cum += byDay.get(key) ?? 0;
    points.push({ date: key, total: cum });
  }
  return points;
}

export function UserGrowthChart({ users }: { users: UserSummaryRow[] }) {
  const data = useMemo(() => buildCumulative(users), [users]);
  if (data.length === 0) {
    return (
      <div className="grid h-56 place-items-center text-xs text-muted-foreground">
        暂无带注册时间的用户。
      </div>
    );
  }
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="user-growth-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={FG} stopOpacity={0.28} />
              <stop offset="100%" stopColor={FG} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            stroke="oklch(1 0 0 / 0.06)"
          />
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
            labelFormatter={(d) => `${d} 累计`}
            formatter={(v) => [`${Number(v)} 人`, "累计用户"]}
          />
          <Area
            type="monotone"
            dataKey="total"
            stroke={FG}
            strokeWidth={2}
            fill="url(#user-growth-fill)"
            dot={false}
            activeDot={{ r: 4, fill: FG }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
