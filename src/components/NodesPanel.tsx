"use client";

import type { ClusterNode, OpsActionRequest } from "@/types/cluster";

interface NodesPanelProps {
  nodes: ClusterNode[];
  onAction: (req: OpsActionRequest) => void;
}

function barColor(pct: number): string {
  if (pct >= 88) return "bg-rose-400";
  if (pct >= 72) return "bg-amber-400";
  return "bg-slate-400";
}

export default function NodesPanel({ nodes, onAction }: NodesPanelProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {nodes.map((n) => {
        const dotCls =
          n.status === "Ready"
            ? "bg-emerald-400"
            : n.status === "NotReady"
              ? "bg-rose-400"
              : "bg-amber-400";

        return (
          <div
            key={n.id}
            className="rounded-lg border border-white/[0.07] bg-[#12161f] p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} />
                <span className="font-mono text-xs text-slate-100">{n.name}</span>
              </div>
              <span className="text-[11px] text-slate-500">{n.status}</span>
            </div>

            <div className="space-y-2 text-[11px]">
              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>CPU</span>
                  <span className="font-mono text-slate-300">{n.cpuPct}%</span>
                </div>
                <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor(n.cpuPct)}`}
                    style={{ width: `${Math.min(100, n.cpuPct)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>MEM</span>
                  <span className="font-mono text-slate-300">{n.memPct}%</span>
                </div>
                <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor(n.memPct)}`}
                    style={{ width: `${Math.min(100, n.memPct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px]">
              <span className="font-mono text-slate-500">Pods {n.podCount}</span>
              {n.status === "Ready" ? (
                <button
                  disabled={n.role === "control-plane"}
                  onClick={() => onAction({ action: "drain_node", targetId: n.id })}
                  className="text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                >
                  排水
                </button>
              ) : (
                <button
                  onClick={() => onAction({ action: "uncordon_node", targetId: n.id })}
                  className="text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  恢复
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
