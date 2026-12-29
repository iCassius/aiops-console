"use client";

import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Folder,
  MessageSquare,
  Plus,
  RotateCcw,
  Server,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { WorkspaceProject } from "@/types/workspace";

interface ProjectSidebarProps {
  projects: WorkspaceProject[];
  activeProjectId: string;
  activeThreadId: string;
  activeAlerts: number;
  onSelectThread: (projectId: string, threadId: string) => void;
  onCreateThread: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onResetWorkspace: () => void;
  onOpenReadme: () => void;
}

export default function ProjectSidebar({
  projects,
  activeProjectId,
  activeThreadId,
  activeAlerts,
  onSelectThread,
  onCreateThread,
  onDeleteProject,
  onOpenNewProject,
  onResetWorkspace,
  onOpenReadme,
}: ProjectSidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <aside className="flex flex-col w-full lg:w-[272px] xl:w-[288px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0c0f16] max-h-[260px] lg:max-h-none lg:h-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-white/[0.06] shrink-0">
        <span className="text-xs font-medium tracking-wide text-slate-300">
          Projects
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenNewProject}
            title="新建空项目并调用实时模型现场生成"
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-slate-100 border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-emerald-300" />
            新建
          </button>
          <button
            onClick={onResetWorkspace}
            title="恢复默认示例"
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-1.5 min-h-0">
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
                    ? "text-slate-100 bg-white/[0.04]"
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
                    <span className="ml-auto rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 shrink-0">
                      {activeAlerts > 0 ? `${activeAlerts} 告警` : "模拟"}
                    </span>
                  ) : isLive ? (
                    <span className="ml-auto rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 shrink-0">
                      Live
                    </span>
                  ) : (
                    <span className="ml-auto rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 shrink-0">
                      示例
                    </span>
                  )}
                </button>
                <button
                  onClick={() => onCreateThread(proj.id)}
                  title={`在「${proj.name}」下新建会话`}
                  className="opacity-65 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-opacity cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                {projects.length > 1 && (
                  <button
                    onClick={() => onDeleteProject(proj.id)}
                    title={`删除项目「${proj.name}」`}
                    className="opacity-65 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isOpen && (
                <div className="pl-6 space-y-0.5">
                  {proj.threads.map((th) => {
                    const isSelected = isActiveProj && th.id === activeThreadId;
                    return (
                      <button
                        key={th.id}
                        onClick={() => onSelectThread(proj.id, th.id)}
                        className={`w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-white/[0.1] text-slate-100 font-medium"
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

      {/* 左下角：图例与 README 说明入口 */}
      <div className="border-t border-white/[0.06] px-3 py-2.5 shrink-0 space-y-2 bg-[#0a0d13]">
        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 px-0.5">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Live 实时生成
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            模拟
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
            示例
          </span>
        </div>
        <button
          onClick={onOpenReadme}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] py-1.5 text-xs text-slate-200 transition-colors cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 text-slate-400" />
          README · 说明文档
        </button>
      </div>
    </aside>
  );
}
