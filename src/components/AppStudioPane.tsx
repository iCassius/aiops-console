"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Eye,
  History,
  Monitor,
  Plus,
  RotateCcw,
  Send,
  Smartphone,
} from "lucide-react";
import type { AppFiles, AppProject } from "@/types/workspace";
import { bundleAppToSrcDoc } from "@/lib/app-templates";

interface AppStudioPaneProps {
  projects: AppProject[];
  activeProject: AppProject;
  onSelectProject: (id: string) => void;
  onNewProject: (prompt: string) => void;
  onIterateProject: (prompt: string) => void;
  onRestoreVersion: (version: number) => void;
  onResetWorkspace: () => void;
}

type StudioTab = "preview" | "code" | "history";
type FileKey = keyof AppFiles;

function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) {
      return (
        <strong key={i} className="font-medium text-slate-100">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith("`") && p.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-white/[0.07] px-1 py-0.5 font-mono text-[11px] text-slate-200">
          {p.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{p}</span>;
  });
}

export default function AppStudioPane({
  projects,
  activeProject,
  onSelectProject,
  onNewProject,
  onIterateProject,
  onRestoreVersion,
  onResetWorkspace,
}: AppStudioPaneProps) {
  const [tab, setTab] = useState<StudioTab>("preview");
  const [fileKey, setFileKey] = useState<FileKey>("index.html");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [input, setInput] = useState("");
  const [newMode, setNewMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  const currentSnap = useMemo(() => {
    return (
      activeProject.snapshots.find(
        (s) => s.version === activeProject.currentVersion
      ) || activeProject.snapshots[activeProject.snapshots.length - 1]
    );
  }, [activeProject]);

  const srcDoc = useMemo(
    () => bundleAppToSrcDoc(currentSnap.files),
    [currentSnap]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeProject.messages.length, activeProject.id]);

  const quickChips = useMemo(() => {
    if (activeProject.kind === "2048") {
      return ["切换为浅色主题", "切换为深色主题", "默认棋盘改为 5×5", "隐藏步数统计"];
    }
    if (activeProject.kind === "tasks") {
      return ["切换为浅色主题", "切换为深色主题", "隐藏任务统计栏", "移除导出 JSON"];
    }
    return ["切换为浅色主题", "切换为深色主题", "大字体"];
  }, [activeProject.kind]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    const looksLikeNewApp =
      newMode ||
      /^(新建|创建一个|生成一个|帮我做一个|做一个)\s*/.test(text) &&
        (text.includes("2048") ||
          text.includes("任务") ||
          text.includes("待办") ||
          text.includes("番茄") ||
          text.includes("便签") ||
          text.includes("应用") ||
          text.includes("游戏"));

    if (looksLikeNewApp) {
      onNewProject(text);
      setNewMode(false);
      setTab("preview");
    } else {
      onIterateProject(text);
    }
    setInput("");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentSnap.files[fileKey]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* 左侧：项目切换 + 对话迭代窗口 */}
      <aside className="flex flex-col h-[420px] lg:h-[calc(100vh-3.25rem)] w-full lg:w-[360px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0e1118]">
        {/* 项目列表栏 */}
        <div className="border-b border-white/[0.07] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">项目与对话</span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setNewMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                  newMode
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 text-slate-300 hover:bg-white/[0.05]"
                }`}
              >
                <Plus className="h-3 w-3" />
                新建
              </button>
              <button
                onClick={onResetWorkspace}
                title="恢复初始样例项目"
                className="rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-slate-400 hover:text-slate-200 hover:bg-white/[0.05] cursor-pointer"
              >
                重置
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {projects.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  onSelectProject(p.id);
                  setNewMode(false);
                }}
                className={`rounded-md px-2 py-1 text-[11px] transition-colors cursor-pointer border ${
                  p.id === activeProject.id && !newMode
                    ? "border-white/20 bg-white/[0.09] text-slate-100"
                    : "border-white/[0.06] text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* 对话记录 */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {newMode ? (
            <div className="rounded-lg border border-white/[0.08] bg-[#131720] p-3.5 text-xs text-slate-300 space-y-2.5">
              <div className="font-medium text-slate-100">新建应用</div>
              <p className="text-[11px] text-slate-400">
                在下方输入想生成的应用描述，或直接点击快捷模板：
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "生成一个可以玩的 2048 游戏",
                  "生成一个任务管理应用",
                  "做一个番茄钟计时器",
                  "做一个 Markdown 便签",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    onClick={() => {
                      onNewProject(tpl);
                      setNewMode(false);
                      setTab("preview");
                    }}
                    className="rounded-md border border-white/10 bg-[#0b0e14] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeProject.messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`rounded-lg px-3 py-2 text-xs max-w-[92%] leading-relaxed ${
                      isUser
                        ? "bg-white/[0.08] text-slate-100"
                        : "w-full bg-[#131720] border border-white/[0.06] text-slate-300"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{renderInline(msg.content)}</div>
                    {!isUser && msg.snapshotVersion && (
                      <div className="mt-1.5 pt-1.5 border-t border-white/[0.05] flex items-center justify-between text-[10px] text-slate-500">
                        <span className="font-mono">snapshot v{msg.snapshotVersion}</span>
                        {msg.snapshotVersion !== activeProject.currentVersion && (
                          <button
                            onClick={() => onRestoreVersion(msg.snapshotVersion!)}
                            className="text-slate-300 hover:text-white cursor-pointer"
                          >
                            恢复此版本
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* 快捷修改 + 输入框 */}
        <div className="border-t border-white/[0.07] p-3 space-y-2">
          {!newMode && (
            <div className="flex flex-wrap gap-1.5">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  onClick={() => onIterateProject(chip)}
                  className="rounded-md border border-white/[0.08] px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0b0e14] px-3 py-2 focus-within:border-white/25 transition-colors"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                newMode
                  ? "描述你想新建的应用（如 2048 游戏、任务管理）..."
                  : "继续描述修改，如：切换为浅色主题"
              }
              className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-600 outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className="text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </aside>

      {/* 右侧：预览 / 代码 / 版本历史 */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#0b0e14]">
        {/* 工作区顶栏 */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2">
          <div className="flex items-center gap-4">
            {(
              [
                { id: "preview", label: "预览", icon: Eye },
                { id: "code", label: "代码", icon: Code2 },
                {
                  id: "history",
                  label: `版本 (${activeProject.snapshots.length})`,
                  icon: History,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 py-1 text-xs border-b transition-colors cursor-pointer ${
                    tab === t.id
                      ? "border-slate-200 text-slate-100"
                      : "border-transparent text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500">
              {activeProject.name} · v{activeProject.currentVersion}
            </span>
            {tab === "preview" && (
              <>
                <button
                  onClick={() => setViewport("desktop")}
                  title="桌面视图"
                  className={`p-1 rounded cursor-pointer ${
                    viewport === "desktop" ? "text-slate-100 bg-white/[0.08]" : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewport("mobile")}
                  title="手机视图"
                  className={`p-1 rounded cursor-pointer ${
                    viewport === "mobile" ? "text-slate-100 bg-white/[0.08]" : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setReloadKey((k) => k + 1)}
                  title="刷新预览"
                  className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Tab 内容 */}
        {tab === "preview" && (
          <div className="flex-1 flex justify-center overflow-auto p-3 lg:p-4 bg-[#090c11]">
            <iframe
              key={`${activeProject.id}-${activeProject.currentVersion}-${reloadKey}`}
              srcDoc={srcDoc}
              title={activeProject.name}
              sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
              className={`h-[calc(100vh-8rem)] min-h-[540px] rounded-xl border border-white/[0.08] bg-[#0b0e14] transition-all ${
                viewport === "mobile" ? "w-[390px]" : "w-full"
              }`}
            />
          </div>
        )}

        {tab === "code" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2 bg-[#0e1118]">
              <div className="flex items-center gap-2">
                {(["index.html", "styles.css", "app.js"] as FileKey[]).map((fk) => (
                  <button
                    key={fk}
                    onClick={() => setFileKey(fk)}
                    className={`rounded px-2.5 py-1 font-mono text-[11px] cursor-pointer ${
                      fileKey === fk
                        ? "bg-white/[0.09] text-slate-100"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {fk}
                  </button>
                ))}
              </div>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/[0.05] cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? "已复制" : "复制"}
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-300 bg-[#0b0e14]">
              {currentSnap.files[fileKey]}
            </pre>
          </div>
        )}

        {tab === "history" && (
          <div className="flex-1 overflow-y-auto p-4">
            <div className="max-w-3xl space-y-2.5">
              {[...activeProject.snapshots].reverse().map((snap) => {
                const isCurrent = snap.version === activeProject.currentVersion;
                return (
                  <div
                    key={snap.id}
                    className="rounded-lg border border-white/[0.07] bg-[#12161f] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-slate-100">
                          v{snap.version}
                        </span>
                        <span className="text-xs text-slate-300 truncate">
                          {snap.label}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] text-emerald-300">当前</span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 truncate">
                        {snap.prompt} ·{" "}
                        {new Date(snap.createdAt).toLocaleString("zh-CN", {
                          hour12: false,
                        })}
                      </div>
                    </div>

                    {!isCurrent && (
                      <button
                        onClick={() => {
                          onRestoreVersion(snap.version);
                          setTab("preview");
                        }}
                        className="shrink-0 rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                      >
                        恢复此版本
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
