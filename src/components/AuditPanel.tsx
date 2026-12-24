"use client";

import type { AuditEntry } from "@/types/cluster";

interface AuditPanelProps {
  logs: AuditEntry[];
}

export default function AuditPanel({ logs }: AuditPanelProps) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#12161f] overflow-hidden">
      <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
        <table className="w-full text-left border-collapse min-w-[560px]">
          <thead className="sticky top-0 bg-[#12161f] border-b border-white/[0.07] text-[11px] text-slate-500">
            <tr>
              <th className="py-2.5 px-4 font-normal">时间</th>
              <th className="py-2.5 px-3 font-normal">来源</th>
              <th className="py-2.5 px-3 font-normal">目标</th>
              <th className="py-2.5 px-4 font-normal">摘要</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] text-xs">
            {logs.map((entry) => (
              <tr key={entry.id} className="hover:bg-white/[0.02]">
                <td className="py-2 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleTimeString("zh-CN", {
                    hour12: false,
                  })}
                </td>
                <td className="py-2 px-3 text-[11px] text-slate-400 whitespace-nowrap">
                  {entry.actor}
                </td>
                <td className="py-2 px-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                  {entry.target}
                </td>
                <td className="py-2 px-4 text-[11px] text-slate-300">
                  {entry.summary}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
