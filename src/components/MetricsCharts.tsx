"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MetricPoint } from "@/types/cluster";

interface MetricsChartsProps {
  metrics: MetricPoint[];
}

type ChartMode = "qps" | "cpu" | "latency";

const MODES: Array<{ id: ChartMode; label: string; unit: string; color: string; dataKey: keyof MetricPoint }> = [
  { id: "qps", label: "QPS", unit: "req/s", color: "#38bdf8", dataKey: "qps" },
  { id: "cpu", label: "CPU", unit: "%", color: "#34d399", dataKey: "cpuPct" },
  { id: "latency", label: "P99 延迟", unit: "ms", color: "#fbbf24", dataKey: "p99Ms" },
];

export default function MetricsCharts({ metrics }: MetricsChartsProps) {
  const [mode, setMode] = useState<ChartMode>("qps");
  const active = MODES.find((m) => m.id === mode)!;

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#12161f] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-200">
          指标趋势
        </div>
        <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#0b0e14] p-0.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`rounded px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                mode === m.id
                  ? "bg-white/[0.09] text-slate-100"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={metrics} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={active.color} stopOpacity={0.2} />
                <stop offset="95%" stopColor={active.color} stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis
              dataKey="time"
              tick={{ fill: "#64748b", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              tick={{ fill: "#64748b", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              unit={active.id === "qps" ? "" : active.unit === "%" ? "%" : ""}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#131720",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: "8px",
                fontSize: "11px",
                color: "#e2e8f0",
              }}
              formatter={(value: number | string) => [`${value} ${active.unit}`, active.label]}
            />
            <Area
              type="monotone"
              dataKey={active.dataKey}
              stroke={active.color}
              strokeWidth={1.75}
              fill="url(#metricFill)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
