"use client";

import type { ClusterState } from "@/types/cluster";

interface KpiStripProps {
  state: ClusterState;
}

export default function KpiStrip({ state }: KpiStripProps) {
  const readyNodes = state.nodes.filter((n) => n.status === "Ready").length;
  const readyPods = state.deployments.reduce((s, d) => s + d.readyReplicas, 0);
  const desiredPods = state.deployments.reduce((s, d) => s + d.desiredReplicas, 0);
  const latest = state.metrics[state.metrics.length - 1];
  const qps = latest?.qps ?? 0;
  const p99 = latest?.p99Ms ?? 0;
  const errRate = latest?.errorRatePct ?? 0;
  const firingAlerts = state.alerts.filter((a) => a.status !== "RESOLVED").length;

  const items = [
    {
      label: "节点 / Pods",
      value: `${readyNodes}/${state.nodes.length} · ${readyPods}/${desiredPods}`,
      alert: readyNodes < state.nodes.length || readyPods < desiredPods,
    },
    {
      label: "吞吐 (QPS)",
      value: qps.toLocaleString(),
      alert: false,
    },
    {
      label: "P99 / 错误率",
      value: `${p99} ms · ${errRate.toFixed(2)}%`,
      alert: p99 >= 220 || errRate >= 2,
    },
    {
      label: "活跃告警",
      value: String(firingAlerts),
      alert: firingAlerts > 0,
    },
  ];

  return (
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-lg border border-white/[0.07] bg-[#12161f] px-4 py-3"
        >
          <div className="text-[11px] text-slate-400">{item.label}</div>
          <div
            className={`mt-1 font-mono text-lg font-medium tracking-tight ${
              item.alert ? "text-rose-300" : "text-slate-100"
            }`}
          >
            {item.value}
          </div>
        </div>
      ))}
    </section>
  );
}
