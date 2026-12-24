"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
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
  appendChatMessage,
  executeOpsAction,
  loadClusterState,
  markCardExecuted,
  tickClusterState,
  triggerChaosScenario,
} from "@/lib/client-cluster-engine";
import { generateBrowserCopilotReply } from "@/lib/client-llm";
import {
  createProjectFromPrompt,
  createSeedWorkspace,
  iterateProject,
  loadWorkspaceState,
  restoreProjectVersion,
  saveWorkspaceState,
} from "@/lib/workspace-store";
import TopBar from "./TopBar";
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

  const handleAction = (
    req: OpsActionRequest & { messageId?: string; actionCardId?: string }
  ) => {
    setState((prev) => {
      if (!prev) return prev;
      const res = executeOpsAction(prev, req);
      showToast(res.message);
      if (req.messageId && req.actionCardId) {
        return markCardExecuted(
          res.state,
          req.messageId,
          req.actionCardId,
          res.message
        );
      }
      return res.state;
    });
  };

  const handleSendChat = async (text: string) => {
    if (!state || sending) return;
    setSending(true);

    const withUser = appendChatMessage(state, {
      role: "user",
      content: text,
    });
    setState(withUser.state);

    const reply = await generateBrowserCopilotReply(
      text,
      withUser.state,
      llmConfig
    );

    const withAssistant = appendChatMessage(withUser.state, {
      role: "assistant",
      content: reply.content,
      llmMode: reply.llmMode,
      modelName: reply.modelName,
      actions: reply.actions,
    });

    let nextState = withAssistant.state;

    if (copilotMode === "auto" && reply.actions.length > 0) {
      for (const act of reply.actions) {
        if (act.risk === "HIGH") continue;
        const exec = executeOpsAction(nextState, {
          ...act.payload,
          actor: "AI Copilot",
        });
        nextState = markCardExecuted(
          exec.state,
          withAssistant.messageId,
          act.id,
          exec.message
        );
      }
    }

    setState(nextState);
    setSending(false);
  };

  const handleExecuteCard = (messageId: string, card: OpsActionCard) => {
    handleAction({
      ...card.payload,
      actor: "AI Copilot",
      messageId,
      actionCardId: card.id,
    });
  };

  if (!state || !workspace) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0e14] text-slate-500 gap-2 text-xs">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        加载中...
      </div>
    );
  }

  const firingAlerts = state.alerts.filter((a) => a.status !== "RESOLVED");
  const hasCritical =
    firingAlerts.some((a) => a.severity === "CRITICAL") ||
    state.nodes.some((n) => n.status === "NotReady");
  const health: "HEALTHY" | "WARNING" | "CRITICAL" = hasCritical
    ? "CRITICAL"
    : firingAlerts.length > 0
      ? "WARNING"
      : "HEALTHY";

  const lastAssistant = [...state.chatHistory]
    .reverse()
    .find((m) => m.role === "assistant");
  const llmMode: LlmMode = llmConfig.baseUrl
    ? lastAssistant?.llmMode || "live"
    : "fallback";
  const llmModel = llmConfig.model || "gpt-4o-mini";

  const activeProject =
    workspace.projects.find((p) => p.id === workspace.activeProjectId) ||
    workspace.projects[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0e14]">
      <TopBar
        mode={workspace.activeMode}
        onChangeMode={(mode) =>
          updateWorkspace((w) => ({ ...w, activeMode: mode }))
        }
        clusterName={state.clusterName}
        health={health}
        activeAlerts={firingAlerts.length}
        liveEnabled={liveEnabled}
        onToggleLive={() => setLiveEnabled((v) => !v)}
        onTriggerChaos={handleTriggerChaos}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-md border border-white/10 bg-[#171c26] px-3 py-2 text-xs text-slate-200 shadow-xl">
          {toast}
        </div>
      )}

      {workspace.activeMode === "app" ? (
        <AppStudioPane
          projects={workspace.projects}
          activeProject={activeProject}
          onSelectProject={(id) =>
            updateWorkspace((w) => ({ ...w, activeProjectId: id }))
          }
          onNewProject={(prompt) => {
            const proj = createProjectFromPrompt(prompt);
            updateWorkspace((w) => ({
              ...w,
              projects: [proj, ...w.projects],
              activeProjectId: proj.id,
            }));
            showToast(`已创建 ${proj.name}`);
          }}
          onIterateProject={(prompt) => {
            updateWorkspace((w) => ({
              ...w,
              projects: w.projects.map((p) =>
                p.id === activeProject.id ? iterateProject(p, prompt) : p
              ),
            }));
            showToast("已生成新版本快照");
          }}
          onRestoreVersion={(version) => {
            updateWorkspace((w) => ({
              ...w,
              projects: w.projects.map((p) =>
                p.id === activeProject.id
                  ? restoreProjectVersion(p, version)
                  : p
              ),
            }));
            showToast(`已恢复至 v${version}`);
          }}
          onResetWorkspace={() => {
            const seed = createSeedWorkspace();
            saveWorkspaceState(seed);
            setWorkspace(seed);
            showToast("已恢复初始样例项目");
          }}
        />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <CopilotSidebar
            messages={state.chatHistory}
            copilotMode={copilotMode}
            onChangeMode={setCopilotMode}
            onSend={handleSendChat}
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
                <NodesPanel nodes={state.nodes} onAction={handleAction} />
                <DeploymentsPanel
                  deployments={state.deployments}
                  onAction={handleAction}
                />
              </div>
            )}

            {activeTab === "alerts" && (
              <AlertsPanel
                alerts={state.alerts}
                onAction={handleAction}
                onAskAi={handleSendChat}
              />
            )}

            {activeTab === "audit" && <AuditPanel logs={state.auditLogs} />}
          </main>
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
