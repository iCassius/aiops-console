"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import type {
  ChaosScenario,
  ClusterState,
  CopilotMode,
  LlmMode,
  LlmOverrideConfig,
  OpsActionCard,
  OpsActionRequest,
} from "@/types/cluster";
import type { AppFiles, WorkspaceState } from "@/types/workspace";
import {
  executeOpsAction,
  loadClusterState,
  tickClusterState,
  triggerChaosScenario,
} from "@/lib/client-cluster-engine";
import { generateBrowserCopilotReply } from "@/lib/client-llm";
import {
  appendAppUserMessage,
  appendLiveErrorToProject,
  appendOpsMessageToThread,
  applyLiveGenerationToProject,
  createBlankLiveProject,
  createNewThread,
  createSeedWorkspace,
  iterateSampleProjectInThread,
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
import ReadmeModal from "./ReadmeModal";
import { DEFAULT_SYSTEM_PROMPT } from "@/lib/default-prompt";

type ActiveTab = "overview" | "alerts" | "audit";

export default function ConsoleApp() {
  const [state, setState] = useState<ClusterState | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("confirm");
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streamChars, setStreamChars] = useState(0);
  const [streamText, setStreamText] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [streamStatus, setStreamStatus] = useState("");
  const [planSteps, setPlanSteps] = useState<
    Array<{ path: string; status: "pending" | "active" | "done" }>
  >([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [llmConfig, setLlmConfig] = useState<LlmOverrideConfig>({
    baseUrl: "",
    apiKey: "",
    model: "gpt-4o-mini",
  });
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_SYSTEM_PROMPT);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 3200);
  }, []);

  const trackEvent = useCallback((event: string, detail?: Record<string, unknown>) => {
    fetch("/api/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, detail }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("aiops-llm-config");
      if (saved) setLlmConfig(JSON.parse(saved));
      const savedPrompt = localStorage.getItem("aiops-system-prompt");
      if (savedPrompt) setSystemPrompt(savedPrompt);
    } catch {
      // ignore
    }
    setState(loadClusterState());
    setWorkspace(loadWorkspaceState());
    trackEvent("page_view");
  }, [trackEvent]);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = setInterval(() => {
      setState((prev) => (prev ? tickClusterState(prev) : prev));
    }, 3000);
    return () => clearInterval(timer);
  }, [liveEnabled]);

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const t = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(t);
  }, [generating]);

  const updateWorkspace = useCallback(
    (updater: (prev: WorkspaceState) => WorkspaceState) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        saveWorkspaceState(next);
        return next;
      });
    },
    []
  );

  /** 调用真实服务端 /api/generate（兼容任意 Content-Type 的 NDJSON 流式解析） */
  const runLiveGeneration = useCallback(
    async (
      projectId: string,
      threadId: string,
      prompt: string,
      currentFiles?: AppFiles
    ) => {
      setGenerating(true);
      setStreamChars(0);
      setStreamText("");
      setStreamReasoning("");
      setStreamStatus("");
      setPlanSteps([]);
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            currentFiles,
            systemPrompt:
              systemPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()
                ? systemPrompt
                : undefined,
          }),
        });

        if (!res.ok) {
          const rawErr = await res.text().catch(() => "");
          let msg = `请求失败（HTTP ${res.status}）`;
          try {
            const parsed = JSON.parse(rawErr) as { error?: string };
            if (parsed?.error) msg = parsed.error;
          } catch {
            if (rawErr.trim()) msg = rawErr.slice(0, 180);
          }
          updateWorkspace((w) => ({
            ...w,
            projects: w.projects.map((p) =>
              p.id === projectId
                ? appendLiveErrorToProject(p, threadId, msg)
                : p
            ),
          }));
          showToast(msg);
          return;
        }

        const handleEvent = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed) return false;
          const evt = JSON.parse(trimmed) as {
            type?: string;
            text?: string;
            path?: string;
            chars?: number;
            error?: string;
            summary?: string;
            files?: AppFiles | string[];
            model?: string;
            latencyMs?: number;
            tokens?: { total?: number };
          };
          if (evt.type === "status" && typeof (evt as { message?: string }).message === "string") {
            setStreamStatus((evt as { message?: string }).message || "");
            return false;
          }
          if (evt.type === "reasoning" && typeof evt.text === "string") {
            setStreamReasoning((prev) => prev + evt.text);
            return false;
          }
          if (evt.type === "plan" && Array.isArray(evt.files)) {
            setPlanSteps(evt.files.map((p) => ({ path: p, status: "pending" })));
            return false;
          }
          if (evt.type === "file_start" && evt.path) {
            setPlanSteps((prev) =>
              prev.map((s) =>
                s.path === evt.path ? { ...s, status: "active" } : s
              )
            );
            return false;
          }
          if (evt.type === "file_done" && evt.path) {
            setPlanSteps((prev) =>
              prev.map((s) =>
                s.path === evt.path ? { ...s, status: "done" } : s
              )
            );
            return false;
          }
          if (evt.type === "delta" && typeof evt.text === "string") {
            setStreamText((prev) => prev + evt.text);
            if (typeof evt.chars === "number") setStreamChars(evt.chars);
            return false;
          }
          if (evt.type === "progress" && typeof evt.chars === "number") {
            setStreamChars(evt.chars);
            return false;
          }
          if (evt.type === "error") {
            const msg = evt.error || "生成失败";
            updateWorkspace((w) => ({
              ...w,
              projects: w.projects.map((p) =>
                p.id === projectId
                  ? appendLiveErrorToProject(p, threadId, msg)
                  : p
              ),
            }));
            showToast(msg);
            return true;
          }
          if (evt.type === "done" && evt.files && !Array.isArray(evt.files)) {
            const finalFiles = evt.files;
            updateWorkspace((w) => ({
              ...w,
              projects: w.projects.map((p) =>
                p.id === projectId
                  ? applyLiveGenerationToProject(p, threadId, {
                      prompt,
                      summary: evt.summary || "已生成最新源码",
                      files: finalFiles,
                      model: evt.model || "live-model",
                      latencyMs: evt.latencyMs || 0,
                      totalTokens: evt.tokens?.total || 0,
                    })
                  : p
              ),
            }));
            showToast(
              `现场生成完成（${((evt.latencyMs || 0) / 1000).toFixed(1)}s）`
            );
            return true;
          }
          return false;
        };

        let finished = false;
        if (res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";
            for (const line of lines) {
              try {
                if (handleEvent(line)) finished = true;
              } catch {
                // ignore non-json fragment
              }
            }
          }
          if (buffer.trim()) {
            try {
              if (handleEvent(buffer)) finished = true;
            } catch {
              // ignore tail fragment
            }
          }
        } else {
          const fullText = await res.text();
          for (const line of fullText.split(/\r?\n/)) {
            try {
              if (handleEvent(line)) finished = true;
            } catch {
              // ignore
            }
          }
        }

        if (!finished) {
          const msg = "生成连接意外中断，请重试。";
          updateWorkspace((w) => ({
            ...w,
            projects: w.projects.map((p) =>
              p.id === projectId
                ? appendLiveErrorToProject(p, threadId, msg)
                : p
            ),
          }));
          showToast(msg);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "网络异常，无法连接生成接口";
        updateWorkspace((w) => ({
          ...w,
          projects: w.projects.map((p) =>
            p.id === projectId
              ? appendLiveErrorToProject(p, threadId, msg)
              : p
          ),
        }));
        showToast(msg);
      } finally {
        setGenerating(false);
        setStreamChars(0);
        setStreamText("");
        setStreamReasoning("");
        setStreamStatus("");
        setPlanSteps([]);
      }
    },
    [showToast, systemPrompt, updateWorkspace]
  );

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
    trackEvent("chaos_trigger", { scenario });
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
    trackEvent("ops_action", { action: req.action, targetId: req.targetId, replicas: req.replicas });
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
    trackEvent("ops_chat", { text: text.slice(0, 120) });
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

  /** 从空项目创建并直接触发真实模型现场生成 */
  const handleCreateLiveProject = (prompt: string) => {
    const clean = prompt.trim();
    if (!clean || generating) return;
    trackEvent("create_project", { prompt: clean.slice(0, 160) });
    const proj = createBlankLiveProject(clean);
    const threadId = proj.threads[0].id;
    updateWorkspace((w) => ({
      projects: [proj, ...w.projects],
      activeProjectId: proj.id,
      activeThreadId: threadId,
    }));
    setNewProjOpen(false);
    setNewProjPrompt("");
    void runLiveGeneration(proj.id, threadId, clean);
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
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#0b0e14]">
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
        <div className="fixed bottom-4 right-4 z-50 rounded-md border border-white/10 bg-[#171c26] px-3 py-2 text-xs text-slate-200 shadow-xl anim-modal max-w-sm">
          {toast}
        </div>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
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
          onDeleteProject={(projectId) => {
            trackEvent("delete_project", { projectId });
            updateWorkspace((w) => {
              const remaining = w.projects.filter((p) => p.id !== projectId);
              if (remaining.length === 0) return w;
              const nextActiveProj =
                w.activeProjectId === projectId
                  ? remaining[0]
                  : remaining.find((p) => p.id === w.activeProjectId) || remaining[0];
              const nextActiveThread =
                w.activeProjectId === projectId
                  ? nextActiveProj.threads[0].id
                  : w.activeThreadId;
              return {
                projects: remaining,
                activeProjectId: nextActiveProj.id,
                activeThreadId: nextActiveThread,
              };
            });
            showToast("已删除项目");
          }}
          onOpenNewProject={() => setNewProjOpen(true)}
          onResetWorkspace={() => {
            const seed = createSeedWorkspace();
            saveWorkspaceState(seed);
            setWorkspace(seed);
            showToast("已恢复默认示例");
          }}
          onOpenReadme={() => {
            trackEvent("open_readme");
            setReadmeOpen(true);
          }}
        />

        {isOpsProject ? (
          <div className="flex-1 flex flex-col lg:flex-row h-full min-h-0 min-w-0 overflow-hidden anim-fade">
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
          <div className="flex-1 flex h-full min-h-0 min-w-0 overflow-hidden anim-fade">
            <AppStudioPane
              project={activeProject}
              thread={activeThread}
              generating={generating}
              elapsedSec={elapsedSec}
              streamChars={streamChars}
              streamText={streamText}
              streamReasoning={streamReasoning}
              streamStatus={streamStatus}
              planSteps={planSteps}
              onSendPrompt={(prompt) => {
                if (activeProject.origin === "live") {
                  const curSnap =
                    activeProject.snapshots?.find(
                      (s) => s.version === activeProject.currentVersion
                    ) ||
                    activeProject.snapshots?.[
                      activeProject.snapshots.length - 1
                    ];
                  updateWorkspace((w) => ({
                    ...w,
                    projects: w.projects.map((p) =>
                      p.id === activeProject.id
                        ? appendAppUserMessage(p, activeThread.id, prompt)
                        : p
                    ),
                  }));
                  void runLiveGeneration(
                    activeProject.id,
                    activeThread.id,
                    prompt,
                    curSnap?.files
                  );
                } else {
                  updateWorkspace((w) => ({
                    ...w,
                    projects: w.projects.map((p) =>
                      p.id === activeProject.id
                        ? iterateSampleProjectInThread(
                            p,
                            activeThread.id,
                            prompt
                          )
                        : p
                    ),
                  }));
                  showToast("已更新示例快照");
                }
              }}
              onRestoreVersion={(version) => {
                updateWorkspace((w) => ({
                  ...w,
                  projects: w.projects.map((p) =>
                    p.id === activeProject.id
                      ? restoreProjectVersionInThread(
                          p,
                          activeThread.id,
                          version
                        )
                      : p
                  ),
                }));
                showToast(`已恢复至 v${version}`);
              }}
            />
          </div>
        )}
      </div>

      {/* 新建空项目（真实模型现场生成） */}
      {newProjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 anim-fade">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#12161f] shadow-2xl overflow-hidden anim-modal">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-medium text-slate-100">
                  新建项目（实时模型现场生成）
                </h2>
              </div>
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
                  if (e.key === "Enter") handleCreateLiveProject(newProjPrompt);
                }}
                placeholder="例如：生成一个可玩的 React 2048"
                className="w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/40 outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  "生成一个可玩的 React 2048",
                  "生成一个可持久化的 React 任务管理应用",
                  "生成一个简洁的 React 番茄钟计时器",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    onClick={() => handleCreateLiveProject(tpl)}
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
                disabled={!newProjPrompt.trim() || generating}
                onClick={() => handleCreateLiveProject(newProjPrompt)}
                className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
              >
                创建并生成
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
        systemPrompt={systemPrompt}
        onSaveSystemPrompt={(next) => {
          setSystemPrompt(next);
          try {
            localStorage.setItem("aiops-system-prompt", next);
          } catch {
            // ignore
          }
        }}
      />
      <ReadmeModal open={readmeOpen} onClose={() => setReadmeOpen(false)} />
    </div>
  );
}
