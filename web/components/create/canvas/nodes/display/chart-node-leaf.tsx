"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, LineChart as LineChartIcon, Pencil } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { chartTypeOf, dispatchDisplayNodeContent, displayNodeSource, parseChartData } from "@/lib/zhiying/display-nodes";
import { DisplayLeafShell, DisplayNodeEmpty, DisplayNodeError, SourceEditor } from "./display-node-shared";

const CHART_PLACEHOLDER = "每行一个数据点：标签, 数值\n一月, 12\n二月, 19";

/**
 * 图表节点（kind: chart，produces:null——查看型终端，不可作下游素材）。
 * 文本数据 → 柱/折线。data.source 为「标签, 数值」行表；chartType 持久化在
 * data.chartType（bar|line）。解析失败行不静默吞：0 有效行 → 失败态；
 * 部分失败 → 图照画 + 告警条。
 */
export function ChartNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const source = displayNodeSource(node);
  const chartType = chartTypeOf(node);
  const [editing, setEditing] = useState(false);
  const parsed = useMemo(() => (typeof source === "string" && source ? parseChartData(source) : { points: [], invalidLines: [] }), [source]);
  const commit = (next: string) => { dispatchDisplayNodeContent(node.id, { source: next }); setEditing(false); };

  const actions = [
    { key: "edit", label: "编辑数据", icon: Pencil, onClick: () => setEditing(true) },
    ...(source ? [
      { key: "bar", label: "柱状图", icon: BarChart3, active: chartType === "bar", onClick: () => dispatchDisplayNodeContent(node.id, { chartType: "bar" }) },
      { key: "line", label: "折线图", icon: LineChartIcon, active: chartType === "line", onClick: () => dispatchDisplayNodeContent(node.id, { chartType: "line" }) },
    ] : []),
  ];

  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--color-line-soft)" strokeOpacity={0.6} />
      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-ink-floor)" }} tickLine={false} axisLine={false} minTickGap={16} />
      <YAxis width={30} tick={{ fontSize: 11, fill: "var(--color-ink-floor)" }} tickLine={false} axisLine={false} />
      <Tooltip
        cursor={{ fill: "var(--color-surface-hover)", opacity: 0.45 }}
        contentStyle={{ background: "var(--color-surface-popover, #fff)", color: "var(--color-ink)", border: "1px solid var(--color-line-soft)", borderRadius: 8, fontSize: 12 }}
        labelStyle={{ color: "var(--color-ink)" }}
      />
    </>
  );

  return (
    <DisplayLeafShell node={node} actions={actions}>
      {editing ? (
        <SourceEditor initialValue={source ?? ""} placeholder={CHART_PLACEHOLDER} onCommit={commit} onCancel={() => setEditing(false)} />
      ) : source === null ? (
        <DisplayNodeError
          message="内容数据格式异常（source 非文本），可编辑修复或清空。"
          onFix={() => setEditing(true)}
          onReset={() => dispatchDisplayNodeContent(node.id, { source: "" })}
        />
      ) : source === "" ? (
        <DisplayNodeEmpty node={node} hint="空图表数据。每行一个点：「标签, 数值」，可切柱状/折线。" onEdit={() => setEditing(true)} />
      ) : parsed.points.length === 0 ? (
        <DisplayNodeError
          message={`数据无法解析：第 ${parsed.invalidLines.join("、")} 行不是「标签, 数值」格式。`}
          onFix={() => setEditing(true)}
          onReset={() => dispatchDisplayNodeContent(node.id, { source: "" })}
        />
      ) : (
        <div className="flex size-full flex-col" data-chart-state="ready">
          <div className="min-h-0 flex-1 px-1 pb-1 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === "line" ? (
                <LineChart data={parsed.points} margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
                  {axes}
                  <Line type="monotone" dataKey="value" stroke="var(--color-accent-info)" strokeWidth={2} dot={{ r: 2, fill: "var(--color-accent-info)" }} />
                </LineChart>
              ) : (
                <BarChart data={parsed.points} margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
                  {axes}
                  <Bar dataKey="value" fill="var(--color-accent-info)" radius={[3, 3, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
          {parsed.invalidLines.length > 0 ? (
            <p className="shrink-0 px-3 pb-1.5 text-[11px] leading-4 text-accent-warning" data-chart-warning>
              {parsed.invalidLines.length} 行无法解析已跳过（第 {parsed.invalidLines.join("、")} 行）
            </p>
          ) : null}
        </div>
      )}
    </DisplayLeafShell>
  );
}
