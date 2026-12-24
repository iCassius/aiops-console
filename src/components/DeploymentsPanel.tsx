"use client";

import type { DeploymentItem, OpsActionRequest } from "@/types/cluster";

interface DeploymentsPanelProps {
  deployments: DeploymentItem[];
  onAction: (req: OpsActionRequest) => void;
}

export default function DeploymentsPanel({
  deployments,
  onAction,
}: DeploymentsPanelProps) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#12161f] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[620px]">
          <thead>
            <tr className="border-b border-white/[0.07] text-[11px] text-slate-500">
              <th className="py-2.5 px-4 font-normal">服务</th>
              <th className="py-2.5 px-3 font-normal">版本</th>
              <th className="py-2.5 px-3 font-normal">副本</th>
              <th className="py-2.5 px-3 font-normal">P99</th>
              <th className="py-2.5 px-3 font-normal">错误率</th>
              <th className="py-2.5 px-4 text-right font-normal">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] text-xs">
            {deployments.map((dep) => {
              const hasBadPod = dep.pods.some((p) => p.status !== "Running");
              const isErr = dep.errorRatePct >= 5 || hasBadPod;
              const isWarn = !isErr && (dep.cpuPct >= 80 || dep.p99Ms >= 260);
              const dot = isErr
                ? "bg-rose-400"
                : isWarn
                  ? "bg-amber-400"
                  : "bg-emerald-400";

              return (
                <tr key={dep.id} className="hover:bg-white/[0.025] transition-colors">
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                      <span className="font-mono text-slate-200">{dep.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                    {dep.version}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono ${
                      dep.readyReplicas < dep.desiredReplicas
                        ? "text-rose-300"
                        : "text-slate-300"
                    }`}
                  >
                    {dep.readyReplicas}/{dep.desiredReplicas}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono ${
                      dep.p99Ms >= 260 ? "text-amber-300" : "text-slate-300"
                    }`}
                  >
                    {dep.p99Ms}ms
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono ${
                      dep.errorRatePct >= 5 ? "text-rose-300" : "text-slate-300"
                    }`}
                  >
                    {dep.errorRatePct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-3 text-[11px]">
                      <button
                        disabled={dep.desiredReplicas >= 8}
                        onClick={() =>
                          onAction({
                            action: "scale_deployment",
                            targetId: dep.id,
                            replicas: dep.desiredReplicas + 1,
                          })
                        }
                        className="text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                      >
                        +1 副本
                      </button>
                      <button
                        onClick={() =>
                          onAction({ action: "restart_pod", targetId: dep.id })
                        }
                        className="text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        重启
                      </button>
                      <button
                        onClick={() =>
                          onAction({
                            action: "rollback_deployment",
                            targetId: dep.id,
                          })
                        }
                        className={
                          dep.errorRatePct >= 5
                            ? "text-rose-300 hover:text-rose-200 cursor-pointer"
                            : "text-slate-400 hover:text-slate-100 cursor-pointer"
                        }
                      >
                        回滚
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
