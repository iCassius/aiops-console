"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  MessageSquare,
  Plus,
  RotateCcw,
  Server,
  Sparkles,
} from "lucide-react";
import type { WorkspaceProject } from "@/types/workspace";

interface ProjectSidebarProps {
  projects: WorkspaceProject[];
  activeProjectId: string;
  activeThreadId: string;
  activeAlerts: number;
  onSelectThread: (projectId: string, threadId: string) => void;
  onCreateThread: (projectId: string) => void;
  onOpenNewProject: () => void;
  onResetWorkspace: () => void;
}

export default function ProjectSidebar({
  projects,
  activeProjectId,
  activeThreadId,
  activeAlerts,
  onSelectThread,
  onCreateThread,
  onOpenNewProject,
  onResetWorkspace,
}: ProjectSidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <aside className="flex flex-col w-full lg:w-[268px] xl:w-[286px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0c0f16] max-h-[260px] lg:max-h-none lg:h-[calc(100vh-3.25rem)]">
      <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-white/[0.06]">
        <span className="text-xs font-medium tracking-wide text-slate-300">
          Projects
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenNewProject}
            title="新建空项目并调用实时模型现场生成"
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-slate-100 border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-emerald-300" />
            新建
          </button>
          <button
            onClick={onResetWorkspace}
            title="恢复默认示例"
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-all active:scale-95 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-1.5">
        {projects.map((proj) => {
          const isOpen = !collapsed[proj.id];
          const isOps = proj.kind === "cluster-ops";
          const isLive = proj.origin === "live";
          const isActiveProj = proj.id === activeProjectId;

          return (
            <div key={proj.id} className="space-y-0.5">
              <div
                className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-2 text-[13px] transition-colors ${
                  isActiveProj
                    ? "text-slate-100 bg-white/[0.03]"
                    : "text-slate-300 hover:text-slate-100 hover:bg-white/[0.03]"
                }`}
              >
                <button
                  onClick={() => toggle(proj.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  )}
                  {isOps ? (
                    <Server className="h-4 w-4 shrink-0 text-amber-400/90" />
                  ) : isLive ? (
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate font-medium">{proj.name}</span>
                  {isOps ? (
                    <span className="ml-auto font-mono text-[10px] text-amber-300/80 shrink-0">
                      {activeAlerts > 0 ? `${activeAlerts} 告警` : "模拟"}
                    </span>
                  ) : isLive ? (
                    <span className="ml-auto font-mono text-[10px] text-emerald-300 shrink-0">
                      Live
                    </span>
                  ) : (
                    <span className="ml-auto font-mono text-[10px] text-slate-500 shrink-0">
                      示例
                    </span>
                  )}
                </button>
                <button
                  onClick={() => onCreateThread(proj.id)}
                  title={`在「${proj.name}」下新建会话`}
                  className="opacity-65 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-all cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {isOpen && (
                <div className="pl-6 space-y-0.5 anim-fade">
                  {proj.threads.map((th) => {
                    const isSelected = isActiveProj && th.id === activeThreadId;
                    return (
                      <button
                        key={th.id}
                        onClick={() => onSelectThread(proj.id, th.id)}
                        className={`w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-all duration-150 cursor-pointer ${
                          isSelected
                            ? "bg-white/[0.1] text-slate-100 font-medium translate-x-0.5"
                            : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.045]"
                        }`}
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{th.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
