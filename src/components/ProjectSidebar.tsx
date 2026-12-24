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
    <aside className="flex flex-col w-full lg:w-[258px] xl:w-[276px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0c0f16] max-h-[260px] lg:max-h-none lg:h-[calc(100vh-3.25rem)]">
      {/* 顶部操作 */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-white/[0.06]">
        <span className="text-xs font-medium tracking-wide text-slate-300">
          Projects
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenNewProject}
            title="新建项目"
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-slate-200 border border-white/10 hover:bg-white/[0.07] transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新建
          </button>
          <button
            onClick={onResetWorkspace}
            title="恢复默认样例"
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-all active:scale-95 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 项目 → 子会话树 */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-1.5">
        {projects.map((proj) => {
          const isOpen = !collapsed[proj.id];
          const isOps = proj.kind === "cluster-ops";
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
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform" />
                  )}
                  {isOps ? (
                    <Server className="h-4 w-4 shrink-0 text-emerald-400/90" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate font-medium">{proj.name}</span>
                  {isOps && activeAlerts > 0 && (
                    <span className="ml-auto font-mono text-[11px] text-rose-300 shrink-0">
                      {activeAlerts}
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
