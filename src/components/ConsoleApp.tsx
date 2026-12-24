"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import type {
  ChaosScenario,
  ClusterState,
  CopilotMode,
  LlmMode,
  LlmOverrideConfig,
  OpsActionCard,
  OpsActionRequest,
} from "@/types/cluster";
import type { WorkspaceState } from "@/types/workspace";
import {
  executeOpsAction,
  loadClusterState,
  tickClusterState,
  triggerChaosScenario,
} from "@/lib/client-cluster-engine";
import { generateBrowserCopilotReply } from "@/lib/client-llm";
import {
  appendOpsMessageToThread,
  createNewThread,
  createProjectFromPrompt,
  createSeedWorkspace,
  iterateProjectInThread,
  loadWorkspaceState,
  markOpsCardExecutedInThread,
  restoreProjectVersionInThread,
  saveWorkspaceState,
} from "@/lib/workspace-store";
import TopBar from "./TopBar";
import ProjectSidebar from "./ProjectSidebar";
import KpiStrip from "./KpiStrip";
import MetricsCharts from "./MetricsCharts";
import NodesPanel from "./NodesPanel";
import DeploymentsPanel from "./DeploymentsPanel";
import AlertsPanel from "./AlertsPanel";
import AuditPanel from "./AuditPanel";
import CopilotSidebar from "./CopilotSidebar";
import AppStudioPane from "./AppStudioPane";
import SettingsModal from "./SettingsModal";

type ActiveTab = "overview" | "alerts" | "audit";

export default function ConsoleApp() {
  const [state, setState] = useState<ClusterState | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("confirm");
  const [sending, setSending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [llmConfig, setLlmConfig] = useState<LlmOverrideConfig>({
    baseUrl: "",
    apiKey: "",
    model: "gpt-4o-mini",
  });
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("aiops-llm-config");
      if (saved) setLlmConfig(JSON.parse(saved));
    } catch {
      // ignore
    }
    setState(loadClusterState());
    setWorkspace(loadWorkspaceState());
  }, []);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = setInterval(() => {
      setState((prev) => (prev ? tickClusterState(prev) : prev));
    }, 3000);
    return () => clearInterval(timer);
  }, [liveEnabled]);

  const updateWorkspace = (updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveWorkspaceState(next);
      return next;
    });
  };

  const handleSaveLlm = (cfg: LlmOverrideConfig) => {
    setLlmConfig(cfg);
    try {
      localStorage.setItem("aiops-llm-config", JSON.stringify(cfg));
    } catch {
      // ignore
    }
    showToast(cfg.baseUrl ? "已保存自定义 LLM 配置" : "已切换为内置引擎");
  };

  const handleTriggerChaos = (scenario: ChaosScenario) => {
    setState((prev) => {
      if (!prev) return prev;
      const res = triggerChaosScenario(prev, scenario);
      showToast(res.message);
      return res.state;
    });
    if (scenario !== "reset_healthy") {
      setActiveTab("alerts");
    }
  };

  const handleOpsAction = (
    req: OpsActionRequest & { messageId?: string; actionCardId?: string }
  ) => {
    if (!state || !workspace) return;
    const res = executeOpsAction(state, req);
    setState(res.state);
    showToast(res.message);

    if (req.messageId && req.actionCardId) {
      updateWorkspace((w) => ({
        ...w,
        projects: w.projects.map((p) =>
          p.id === w.activeProjectId
            ? markOpsCardExecutedInThread(
                p,
                w.activeThreadId,
                req.messageId!,
                req.actionCardId!,
                res.message
              )
            : p
        ),
      }));
    }
  };

  const handleSendOpsChat = async (text: string) => {
    if (!state || !workspace || sending) return;
    const projId = workspace.activeProjectId;
    const threadId = workspace.activeThreadId;
    setSending(true);

    updateWorkspace((w) => ({
      ...w,
      projects: w.projects.map((p) =>
        p.id === projId
          ? appendOpsMessageToThread(p, threadId, { role: "user", content: text })
              .project
          : p
      ),
    }));

    const reply = await generateBrowserCopilotReply(text, state, llmConfig);

    let assistantMsgId = "";
    updateWorkspace((w) => ({
      ...w,
      projects: w.projects.map((p) => {
        if (p.id !== projId) return p;
        const added = appendOpsMessageToThread(p, threadId, {
          role: "assistant",
          content: reply.content,
          llmMode: reply.llmMode,
          modelName: reply.modelName,
          actions: reply.actions,
        });
        assistantMsgId = added.messageId;
        return added.project;
      }),
    }));

    if (copilotMode === "auto" && reply.actions.length > 0) {
      let curState = state;
      for (const act of reply.actions) {
        if (act.risk === "HIGH") continue;
        const exec = executeOpsAction(curState, {
          ...act.payload,
          actor: "AI Copilot",
        });
        curState = exec.state;
        updateWorkspace((w) => ({
          ...w,
          projects: w.projects.map((p) =>
            p.id === projId
              ? markOpsCardExecutedInThread(
                  p,
                  threadId,
                  assistantMsgId,
                  act.id,
                  exec.message
                )
              : p
          ),
        }));
      }
      setState(curState);
    }

    setSending(false);
  };

  const handleExecuteCard = (messageId: string, card: OpsActionCard) => {
    handleOpsAction({
      ...card.payload,
      actor: "AI Copilot",
      messageId,
      actionCardId: card.id,
    });
  };

  const handleCreateProject = (prompt: string) => {
    const clean = prompt.trim();
    if (!clean) return;
    const proj = createProjectFromPrompt(clean);
    updateWorkspace((w) => ({
      projects: [proj, ...w.projects],
      activeProjectId: proj.id,
      activeThreadId: proj.threads[0].id,
    }));
    setNewProjOpen(false);
    setNewProjPrompt("");
    showToast(`已创建项目「${proj.name}」`);
  };

  if (!state || !workspace) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0e14] text-slate-500 gap-2 text-xs">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        加载中...
      </div>
    );
  }

  const activeProject =
    workspace.projects.find((p) => p.id === workspace.activeProjectId) ||
    workspace.projects[0];
  const activeThread =
    activeProject.threads.find((t) => t.id === workspace.activeThreadId) ||
    activeProject.threads[0];
  const isOpsProject = activeProject.kind === "cluster-ops";

  const firingAlerts = state.alerts.filter((a) => a.status !== "RESOLVED");
  const hasCritical =
    firingAlerts.some((a) => a.severity === "CRITICAL") ||
    state.nodes.some((n) => n.status === "NotReady");
  const health: "HEALTHY" | "WARNING" | "CRITICAL" = hasCritical
    ? "CRITICAL"
    : firingAlerts.length > 0
      ? "WARNING"
      : "HEALTHY";

  const opsMessages = activeThread.opsMessages || [];
  const lastAssistant = [...opsMessages]
    .reverse()
    .find((m) => m.role === "assistant");
  const llmMode: LlmMode = llmConfig.baseUrl
    ? lastAssistant?.llmMode || "live"
    : "fallback";
  const llmModel = llmConfig.model || "gpt-4o-mini";

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0e14]">
      <TopBar
        projectName={activeProject.name}
        threadTitle={activeThread.title}
        isOpsProject={isOpsProject}
        clusterName={state.clusterName}
        health={health}
        activeAlerts={firingAlerts.length}
        liveEnabled={liveEnabled}
        onToggleLive={() => setLiveEnabled((v) => !v)}
        onTriggerChaos={handleTriggerChaos}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-md border border-white/10 bg-[#171c26] px-3 py-2 text-xs text-slate-200 shadow-xl anim-modal">
          {toast}
        </div>
      )}

      {/* 统一三栏工作台：左侧项目与子会话树 | 中间会话窗口 | 右侧工作区 */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <ProjectSidebar
          projects={workspace.projects}
          activeProjectId={activeProject.id}
          activeThreadId={activeThread.id}
          activeAlerts={firingAlerts.length}
          onSelectThread={(projectId, threadId) =>
            updateWorkspace((w) => ({
              ...w,
              activeProjectId: projectId,
              activeThreadId: threadId,
            }))
          }
          onCreateThread={(projectId) => {
            updateWorkspace((w) => {
              let createdId = w.activeThreadId;
              const nextProjects = w.projects.map((p) => {
                if (p.id !== projectId) return p;
                const res = createNewThread(p);
                createdId = res.threadId;
                return res.project;
              });
              return {
                projects: nextProjects,
                activeProjectId: projectId,
                activeThreadId: createdId,
              };
            });
            showToast("已新建子会话");
          }}
          onOpenNewProject={() => setNewProjOpen(true)}
          onResetWorkspace={() => {
            const seed = createSeedWorkspace();
            saveWorkspaceState(seed);
            setWorkspace(seed);
            showToast("已恢复初始样例项目");
          }}
        />

        {isOpsProject ? (
          <div key={`${activeProject.id}-${activeThread.id}`} className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0 anim-panel">
            <CopilotSidebar
              messages={opsMessages}
              copilotMode={copilotMode}
              onChangeMode={setCopilotMode}
              onSend={handleSendOpsChat}
              onExecuteCard={handleExecuteCard}
              sending={sending}
              llmMode={llmMode}
              llmModel={llmModel}
            />

            <main className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-4 min-w-0">
              <KpiStrip state={state} />
              <MetricsCharts metrics={state.metrics} />

              <div className="flex items-center gap-4 border-b border-white/[0.07]">
                {(
                  [
                    { id: "overview", label: "节点与服务" },
                    {
                      id: "alerts",
                      label:
                        firingAlerts.length > 0
                          ? `告警 (${firingAlerts.length})`
                          : "告警",
                    },
                    { id: "audit", label: "审计" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`pb-2 text-xs border-b transition-colors cursor-pointer ${
                      activeTab === t.id
                        ? "border-slate-200 text-slate-100"
                        : "border-transparent text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeTab === "overview" && (
                <div className="space-y-4">
                  <NodesPanel nodes={state.nodes} onAction={handleOpsAction} />
                  <DeploymentsPanel
                    deployments={state.deployments}
                    onAction={handleOpsAction}
                  />
                </div>
              )}

              {activeTab === "alerts" && (
                <AlertsPanel
                  alerts={state.alerts}
                  onAction={handleOpsAction}
                  onAskAi={handleSendOpsChat}
                />
              )}

              {activeTab === "audit" && <AuditPanel logs={state.auditLogs} />}
            </main>
          </div>
        ) : (
          <div key={activeProject.id} className="flex-1 flex min-h-0 min-w-0 anim-panel">
            <AppStudioPane
              project={activeProject}
              thread={activeThread}
              onIterateProject={(prompt) => {
                updateWorkspace((w) => ({
                  ...w,
                  projects: w.projects.map((p) =>
                    p.id === activeProject.id
                      ? iterateProjectInThread(p, activeThread.id, prompt)
                      : p
                  ),
                }));
                showToast("已生成新版本快照");
              }}
              onRestoreVersion={(version) => {
                updateWorkspace((w) => ({
                  ...w,
                  projects: w.projects.map((p) =>
                    p.id === activeProject.id
                      ? restoreProjectVersionInThread(p, activeThread.id, version)
                      : p
                  ),
                }));
                showToast(`已恢复至 v${version}`);
              }}
            />
          </div>
        )}
      </div>

      {/* 新建项目弹窗 */}
      {newProjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 anim-fade">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#12161f] shadow-2xl overflow-hidden anim-modal">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <h2 className="text-sm font-medium text-slate-100">新建项目</h2>
              <button
                onClick={() => setNewProjOpen(false)}
                className="text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <input
                value={newProjPrompt}
                onChange={(e) => setNewProjPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateProject(newProjPrompt);
                }}
                placeholder="输入需求，如：生成一个 2048 游戏"
                className="w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/25 outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  "生成一个可以玩的 2048 游戏",
                  "生成一个任务管理应用",
                  "做一个番茄钟计时器",
                  "做一个 Markdown 便签",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    onClick={() => handleCreateProject(tpl)}
                    className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/[0.06] cursor-pointer"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-white/[0.07] px-5 py-3">
              <button
                onClick={() => setNewProjOpen(false)}
                className="rounded-md px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                取消
              </button>
              <button
                disabled={!newProjPrompt.trim()}
                onClick={() => handleCreateProject(newProjPrompt)}
                className="rounded-md bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-900 hover:bg-white disabled:opacity-40 cursor-pointer"
              >
                创建
              </button>
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={llmConfig}
        onSave={handleSaveLlm}
      />
    </div>
  );
}
