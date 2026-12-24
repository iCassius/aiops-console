"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Zap,
} from "lucide-react";
import type { ChaosScenario } from "@/types/cluster";

interface TopBarProps {
  mode: "app" | "aiops";
  onChangeMode: (mode: "app" | "aiops") => void;
  clusterName: string;
  health: "HEALTHY" | "WARNING" | "CRITICAL";
  activeAlerts: number;
  liveEnabled: boolean;
  onToggleLive: () => void;
  onTriggerChaos: (scenario: ChaosScenario) => void;
  onOpenSettings: () => void;
}

const CHAOS_ITEMS: Array<{ id: ChaosScenario; label: string; desc: string }> = [
  { id: "cpu_spike", label: "CPU 飙升", desc: "order-service 负载异常" },
  { id: "oom_crash", label: "Pod OOM 崩溃", desc: "payment-api 异常重启" },
  { id: "node_down", label: "节点失联", desc: "node-03 NotReady" },
  { id: "gateway_5xx", label: "网关 5xx 异常", desc: "api-gateway v2.4.2 回归" },
];

export default function TopBar({
  mode,
  onChangeMode,
  clusterName,
  health,
  activeAlerts,
  liveEnabled,
  onToggleLive,
  onTriggerChaos,
  onOpenSettings,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const dotColor =
    health === "CRITICAL"
      ? "bg-rose-400"
      : health === "WARNING"
        ? "bg-amber-400"
        : "bg-emerald-400";

  return (
    <header className="sticky top-0 z-30 h-13 border-b border-white/[0.07] bg-[#0b0e14]/95 px-4 backdrop-blur flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <Activity className="h-4 w-4 text-slate-300 shrink-0" />
        <span className="text-sm font-medium text-slate-100 tracking-tight truncate">
          AIOps Studio
        </span>

        {/* 统一平台模式切换 */}
        <div className="flex rounded-md border border-white/[0.08] bg-[#12161f] p-0.5 text-xs ml-1">
          <button
            onClick={() => onChangeMode("app")}
            className={`rounded px-2.5 py-0.5 transition-colors cursor-pointer ${
              mode === "app"
                ? "bg-white/[0.1] text-slate-100"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            应用构建
          </button>
          <button
            onClick={() => onChangeMode("aiops")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-0.5 transition-colors cursor-pointer ${
              mode === "aiops"
                ? "bg-white/[0.1] text-slate-100"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
            集群运维
            {activeAlerts > 0 && (
              <span className="font-mono text-[10px] text-rose-300">
                {activeAlerts}
              </span>
            )}
          </button>
        </div>

        {mode === "aiops" && (
          <span className="hidden md:inline font-mono text-xs text-slate-500">
            {clusterName}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {mode === "aiops" && (
          <>
            <button
              onClick={onToggleLive}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              {liveEnabled ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>Live</span>
                  <Pause className="h-3 w-3 text-slate-500" />
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-slate-400" />
                  <span>已暂停</span>
                </>
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <Zap className="h-3 w-3 text-amber-400" />
                <span>故障注入</span>
                <ChevronDown className="h-3 w-3 text-slate-500" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-lg border border-white/10 bg-[#131720] p-1 shadow-xl z-50">
                  {CHAOS_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setMenuOpen(false);
                        onTriggerChaos(item.id);
                      }}
                      className="w-full rounded-md px-2.5 py-1.5 text-left hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-slate-200">{item.label}</div>
                      <div className="text-[11px] text-slate-500">{item.desc}</div>
                    </button>
                  ))}
                  <div className="my-1 border-t border-white/[0.07]" />
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onTriggerChaos("reset_healthy");
                    }}
                    className="w-full flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-white/[0.06] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3 text-slate-400" />
                    重置健康状态
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        <button
          onClick={onOpenSettings}
          title="LLM API 设置"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
