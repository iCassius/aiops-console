"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Eye,
  History,
  Monitor,
  RotateCcw,
  Send,
  Smartphone,
} from "lucide-react";
import type { AppFiles, ProjectThread, WorkspaceProject } from "@/types/workspace";
import { bundleAppToSrcDoc } from "@/lib/app-templates";

interface AppStudioPaneProps {
  project: WorkspaceProject;
  thread: ProjectThread;
  onIterateProject: (prompt: string) => void;
  onRestoreVersion: (version: number) => void;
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
  project,
  thread,
  onIterateProject,
  onRestoreVersion,
}: AppStudioPaneProps) {
  const [tab, setTab] = useState<StudioTab>("preview");
  const [fileKey, setFileKey] = useState<FileKey>("index.html");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [input, setInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  const snapshots = project.snapshots || [];
  const currentVersion = project.currentVersion || 1;
  const messages = thread.appMessages || [];

  const currentSnap = useMemo(() => {
    return (
      snapshots.find((s) => s.version === currentVersion) ||
      snapshots[snapshots.length - 1]
    );
  }, [snapshots, currentVersion]);

  const srcDoc = useMemo(
    () => (currentSnap ? bundleAppToSrcDoc(currentSnap.files) : ""),
    [currentSnap]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, thread.id]);

  const quickChips = useMemo(() => {
    if (project.kind === "2048") {
      return ["切换为浅色主题", "切换为深色主题", "默认棋盘改为 5×5", "隐藏步数统计"];
    }
    if (project.kind === "tasks") {
      return ["切换为浅色主题", "切换为深色主题", "隐藏任务统计栏", "移除导出 JSON"];
    }
    return ["切换为浅色主题", "切换为深色主题", "大字体"];
  }, [project.kind]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    onIterateProject(text);
    setInput("");
  };

  const handleCopy = async () => {
    if (!currentSnap) return;
    try {
      await navigator.clipboard.writeText(currentSnap.files[fileKey]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  if (!currentSnap) return null;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0">
      {/* 中间：当前子会话聊天区 */}
      <section className="flex flex-col h-[360px] lg:h-[calc(100vh-3.25rem)] w-full lg:w-[340px] xl:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0e1118]">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-100 truncate">
              {thread.title}
            </div>
            <div className="text-[11px] text-slate-500">
              当前基准 v{currentVersion}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3" key={thread.id}>
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex flex-col anim-msg ${isUser ? "items-end" : "items-start"}`}
              >
                <div
                  className={`rounded-lg px-3 py-2 text-xs max-w-[94%] leading-relaxed ${
                    isUser
                      ? "bg-white/[0.08] text-slate-100"
                      : "w-full bg-[#131720] border border-white/[0.06] text-slate-300"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{renderInline(msg.content)}</div>
                  {!isUser && msg.snapshotVersion && (
                    <div className="mt-1.5 pt-1.5 border-t border-white/[0.05] flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-mono">v{msg.snapshotVersion}</span>
                      {msg.snapshotVersion !== currentVersion && (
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
          })}
          <div ref={endRef} />
        </div>

        <div className="border-t border-white/[0.07] p-3 space-y-2">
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

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0b0e14] px-3 py-2 focus-within:border-white/25 transition-colors"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="继续描述修改需求..."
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
      </section>

      {/* 右侧：预览 / 代码 / 版本历史 */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#0b0e14]">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2">
          <div className="flex items-center gap-4">
            {(
              [
                { id: "preview", label: "预览", icon: Eye },
                { id: "code", label: "代码", icon: Code2 },
                { id: "history", label: `版本 (${snapshots.length})`, icon: History },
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
              v{currentVersion}
            </span>
            {tab === "preview" && (
              <>
                <button
                  onClick={() => setViewport("desktop")}
                  title="桌面视图"
                  className={`p-1 rounded cursor-pointer ${
                    viewport === "desktop"
                      ? "text-slate-100 bg-white/[0.08]"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewport("mobile")}
                  title="手机视图"
                  className={`p-1 rounded cursor-pointer ${
                    viewport === "mobile"
                      ? "text-slate-100 bg-white/[0.08]"
                      : "text-slate-500 hover:text-slate-300"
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

        {tab === "preview" && (
          <div className="flex-1 flex justify-center overflow-auto p-3 lg:p-4 bg-[#090c11] anim-panel">
            <iframe
              key={`${project.id}-${currentVersion}-${reloadKey}`}
              srcDoc={srcDoc}
              title={project.name}
              sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
              className={`h-[calc(100vh-8rem)] min-h-[540px] rounded-xl border border-white/[0.08] bg-[#0b0e14] transition-all duration-200 ${
                viewport === "mobile" ? "w-[390px]" : "w-full"
              }`}
            />
          </div>
        )}

        {tab === "code" && (
          <div className="flex-1 flex flex-col min-h-0 anim-panel">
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
          <div className="flex-1 overflow-y-auto p-4 anim-panel">
            <div className="max-w-3xl space-y-2.5">
              {[...snapshots].reverse().map((snap) => {
                const isCurrent = snap.version === currentVersion;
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
