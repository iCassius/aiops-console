"use client";

import type { AlertItem, OpsActionRequest } from "@/types/cluster";

interface AlertsPanelProps {
  alerts: AlertItem[];
  onAction: (req: OpsActionRequest) => void;
  onAskAi: (prompt: string) => void;
}

export default function AlertsPanel({
  alerts,
  onAction,
  onAskAi,
}: AlertsPanelProps) {
  const active = alerts.filter((a) => a.status !== "RESOLVED");

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#12161f] overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
        <span className="text-xs font-medium text-slate-200">
          活跃告警 ({active.length})
        </span>
        {active.length > 0 && (
          <button
            onClick={() => onAction({ action: "auto_remediate_all" })}
            className="text-[11px] text-emerald-300 hover:text-emerald-200 cursor-pointer"
          >
            一键自愈
          </button>
        )}
      </div>

      {active.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          当前无活跃告警
        </div>
      ) : (
        <div className="divide-y divide-white/[0.05]">
          {active.map((a) => (
            <div
              key={a.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 hover:bg-white/[0.02]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      a.severity === "CRITICAL" ? "bg-rose-400" : "bg-amber-400"
                    }`}
                  />
                  <span className="text-xs text-slate-100 truncate">{a.title}</span>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {a.metricValue}
                  </span>
                </div>
                <div className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                  {a.targetName} · 阈值 {a.threshold}
                </div>
              </div>

              <div className="flex items-center gap-3 pl-3.5 sm:pl-0 text-[11px] shrink-0">
                <button
                  onClick={() =>
                    onAskAi(`诊断告警：${a.title}（${a.targetName}，指标 ${a.metricValue}）`)
                  }
                  className="text-sky-300 hover:text-sky-200 cursor-pointer"
                >
                  诊断
                </button>
                {a.status === "FIRING" && (
                  <button
                    onClick={() => onAction({ action: "ack_alert", alertId: a.id })}
                    className="text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    确认
                  </button>
                )}
                <button
                  onClick={() => onAction({ action: "resolve_alert", alertId: a.id })}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  关闭
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
