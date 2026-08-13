"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { AuditLogRow } from "@/lib/zhiying/admin/client";

// ponytail: admin is always dark-scoped; recharts needs concrete colors (CSS vars don't
// resolve in SVG fill/stroke attributes), so this mirrors the dark --muted-foreground token.
const MUTED = "oklch(0.708 0 0)";

type Point = { date: string; label: string; count: number };

function buildLast14Days(events: AuditLogRow[]): Point[] {
  const map = new Map<string, number>();
  for (const e of events) {
    const key = e.createdAt.slice(0, 10);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  const today = new Date();
  const points: Point[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    points.push({ date: key, label: key.slice(5), count: map.get(key) ?? 0 });
  }
  return points;
}

export function AuditActivityChart({ events }: { events: AuditLogRow[] }) {
  const data = useMemo(() => buildLast14Days(events), [events]);
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="oklch(1 0 0 / 0.06)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: MUTED }}
            tickLine={false}
            axisLine={false}
            minTickGap={8}
            interval="preserveStartEnd"
          />
          <YAxis
            allowDecimals={false}
            width={28}
            tick={{ fontSize: 11, fill: MUTED }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: "oklch(1 0 0 / 0.04)" }}
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 12,
              color: "var(--foreground)",
            }}
            formatter={(v) => [`${Number(v)} 条`, "审计事件"]}
          />
          <Bar
            dataKey="count"
            fill={MUTED}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
