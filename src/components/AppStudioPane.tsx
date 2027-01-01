"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  History,
  Loader2,
  Monitor,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { ProjectThread, WorkspaceProject } from "@/types/workspace";
import { bundleFilesToSrcDoc, isReactProject } from "@/lib/react-bundler";

interface AppStudioPaneProps {
  project: WorkspaceProject;
  thread: ProjectThread;
  generating: boolean;
  elapsedSec: number;
  streamChars?: number;
  streamText?: string;
  streamReasoning?: string;
  streamStatus?: string;
  planSteps?: Array<{ path: string; status: "pending" | "active" | "done" }>;
  onSendPrompt: (prompt: string) => void;
  onRestoreVersion: (version: number) => void;
}

type StudioTab = "preview" | "code" | "history";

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
        <code
          key={i}
          className="rounded bg-white/[0.07] px-1 py-0.5 font-mono text-[11px] text-slate-200"
        >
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
  generating,
  elapsedSec,
  streamChars = 0,
  streamText = "",
  streamReasoning = "",
  streamStatus = "",
  planSteps = [],
  onSendPrompt,
  onRestoreVersion,
}: AppStudioPaneProps) {
  const [tab, setTab] = useState<StudioTab>("preview");
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [input, setInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [showReasoning, setShowReasoning] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const streamBoxRef = useRef<HTMLPreElement>(null);
  const reasoningRef = useRef<HTMLPreElement>(null);

  const snapshots = project.snapshots || [];
  const currentVersion = project.currentVersion || 0;
  const messages = thread.appMessages || [];
  const isLive = project.origin === "live";

  const currentSnap = useMemo(() => {
    if (snapshots.length === 0) return null;
    return (
      snapshots.find((s) => s.version === currentVersion) ||
      snapshots[snapshots.length - 1]
    );
  }, [snapshots, currentVersion]);

  const fileKeys = useMemo(
    () => (currentSnap ? Object.keys(currentSnap.files) : []),
    [currentSnap]
  );

  useEffect(() => {
    if (fileKeys.length > 0 && (!selectedFile || !fileKeys.includes(selectedFile))) {
      setSelectedFile(fileKeys[0]);
    }
  }, [fileKeys, selectedFile]);

  const srcDoc = useMemo(() => {
    if (!currentSnap) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return bundleFilesToSrcDoc(currentSnap.files, origin);
  }, [currentSnap]);

  const isReact = useMemo(
    () => (currentSnap ? isReactProject(currentSnap.files) : false),
    [currentSnap]
  );

  useEffect(() => {
    setPreviewErr(null);
  }, [project.id, currentVersion, reloadKey]);

  useEffect(() => {
    function onMsg(e: MessageEvent) {
      if (e.data && e.data.type === "preview-error") {
        setPreviewErr(String(e.data.message || "预览运行异常"));
      } else if (e.data && e.data.type === "preview-ready") {
        setPreviewErr(null);
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, thread.id]);

  useEffect(() => {
    if (streamBoxRef.current) {
      streamBoxRef.current.scrollTop = streamBoxRef.current.scrollHeight;
    }
  }, [streamText]);

  useEffect(() => {
    if (reasoningRef.current) {
      reasoningRef.current.scrollTop = reasoningRef.current.scrollHeight;
    }
  }, [streamReasoning]);

  const quickChips = useMemo(() => {
    if (isLive) {
      return ["改成浅色主题", "增加撤销上一步功能", "优化移动端适配"];
    }
    if (project.kind === "2048") {
      return ["切换为浅色主题", "切换为深色主题", "默认棋盘改为 5×5", "隐藏步数统计"];
    }
    if (project.kind === "tasks") {
      return ["切换为浅色主题", "切换为深色主题", "隐藏任务统计栏", "移除导出 JSON"];
    }
    return ["切换为浅色主题", "切换为深色主题", "大字体"];
  }, [isLive, project.kind]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || generating) return;
    onSendPrompt(text);
    setInput("");
  };

  const handleCopy = async () => {
    if (!currentSnap || !selectedFile) return;
    try {
      await navigator.clipboard.writeText(currentSnap.files[selectedFile] || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-full min-h-0 min-w-0 overflow-hidden">
      {/* 中间：当前子会话聊天区（固定高度，切换零抖动） */}
      <section className="flex flex-col h-[360px] lg:h-full w-full lg:w-[356px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0e1118] overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5 gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100 truncate">
              {isLive && <Sparkles className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
              <span className="truncate">{thread.title}</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {isLive
                ? currentVersion > 0
                  ? `Live 实时生成 · 当前 v${currentVersion}`
                  : "Live 空项目 · 等待生成"
                : `预置示例 · 当前 v${currentVersion}`}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const isErr = msg.engine === "error";
            return (
              <div
                key={msg.id}
                className={`flex flex-col anim-fade ${isUser ? "items-end" : "items-start"}`}
              >
                <div
                  className={`rounded-lg px-3 py-2 text-xs max-w-[94%] leading-relaxed ${
                    isUser
                      ? "bg-white/[0.08] text-slate-100"
                      : isErr
                        ? "w-full bg-rose-950/50 border border-rose-500/40 text-rose-200"
                        : "w-full bg-[#131720] border border-white/[0.06] text-slate-300"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{renderInline(msg.content)}</div>
                  {!isUser && (msg.snapshotVersion || msg.engine === "live") && (
                    <div className="mt-1.5 pt-1.5 border-t border-white/[0.05] flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span className="font-mono">
                        {msg.engine === "live"
                          ? `Live${msg.latencyMs ? ` · ${(msg.latencyMs / 1000).toFixed(1)}s` : ""}${msg.totalTokens ? ` · ${msg.totalTokens} tok` : ""}`
                          : "示例"}
                        {msg.snapshotVersion ? ` · v${msg.snapshotVersion}` : ""}
                      </span>
                      {msg.snapshotVersion && msg.snapshotVersion !== currentVersion && (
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

          {generating && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-2 text-xs text-emerald-200 flex items-center gap-2 shrink-0">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>
                正在流式生成代码 ·{" "}
                <span className="font-mono">
                  {elapsedSec}s{streamChars > 0 ? ` · ${streamChars.toLocaleString()} chars` : ""}
                </span>
              </span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-white/[0.07] p-3 space-y-2 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {quickChips.map((chip) => (
              <button
                key={chip}
                disabled={generating}
                onClick={() => onSendPrompt(chip)}
                className="rounded-md border border-white/[0.08] px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] disabled:opacity-40 transition-colors cursor-pointer"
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
              disabled={generating}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isLive ? "描述修改需求（直连实时模型）..." : "修改当前示例..."
              }
              className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-600 outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || generating}
              className="text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </section>

      {/* 右侧：实时流式代码 / 预览 / 代码 / 版本历史 */}
      <main className="flex-1 flex flex-col h-full min-h-0 min-w-0 bg-[#0b0e14] overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2 shrink-0">
          <div className="flex items-center gap-4">
            {(
              [
                { id: "preview", label: "预览", icon: Eye },
                { id: "code", label: `代码 (${fileKeys.length})`, icon: Code2 },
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
            {currentSnap && (
              <span className="font-mono text-[11px] text-slate-500">
                {isReact ? "React · " : ""}v{currentVersion}
              </span>
            )}
            {tab === "preview" && currentSnap && !generating && (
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

        {/* 流式生成期间：显示动态思考过程（可折叠）+ 多文件规划进度 + 实时源码文本 */}
        {generating ? (
          <div className="flex-1 flex flex-col min-h-0 p-4 bg-[#090c11] overflow-hidden gap-2.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07] shrink-0">
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {streamStatus ||
                    (planSteps.length > 0
                      ? "分阶段逐文件生成中..."
                      : "阶段 1/2：正在思考并规划文件结构...")}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {elapsedSec}s · {streamChars.toLocaleString()} chars
              </span>
            </div>

            {planSteps.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-white/[0.06] shrink-0">
                {planSteps.map((step) => (
                  <span
                    key={step.path}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] ${
                      step.status === "done"
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                        : step.status === "active"
                          ? "border-sky-500/40 bg-sky-500/10 text-sky-200"
                          : "border-white/[0.08] bg-white/[0.02] text-slate-500"
                    }`}
                  >
                    {step.status === "done" ? (
                      <Check className="h-3 w-3" />
                    ) : step.status === "active" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-600" />
                    )}
                    {step.path}
                  </span>
                ))}
              </div>
            )}

            {streamReasoning && (
              <div className="rounded-lg border border-white/[0.07] bg-[#0e121a] overflow-hidden shrink-0">
                <button
                  onClick={() => setShowReasoning((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {showReasoning ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    思考过程（{streamReasoning.length.toLocaleString()} chars）
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {showReasoning ? "收起" : "展开"}
                  </span>
                </button>
                {showReasoning && (
                  <pre
                    ref={reasoningRef}
                    className="max-h-40 overflow-auto px-3 pb-2.5 font-mono text-[11px] leading-relaxed text-slate-500 whitespace-pre-wrap break-words border-t border-white/[0.05] pt-2"
                  >
                    {streamReasoning}
                  </pre>
                )}
              </div>
            )}

            <pre
              ref={streamBoxRef}
              className="flex-1 overflow-auto font-mono text-xs leading-relaxed text-slate-300 whitespace-pre-wrap break-words"
            >
              {streamText || "等待模型完成推理并输出代码..."}
            </pre>
          </div>
        ) : (
          <>
            {previewErr && tab === "preview" && (
              <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span className="truncate">预览报错：{previewErr}</span>
                </div>
                {isLive && (
                  <button
                    onClick={() =>
                      onSendPrompt(`修复当前预览运行报错：\n${previewErr.slice(0, 600)}`)
                    }
                    className="shrink-0 rounded border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-rose-500/30 cursor-pointer"
                  >
                    让模型修复
                  </button>
                )}
              </div>
            )}

            {!currentSnap ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 gap-3">
                <Sparkles className="h-7 w-7 text-slate-600" />
                <div className="text-sm text-slate-300">尚无生成产物</div>
                <div className="text-xs text-slate-500 max-w-sm">
                  在左侧输入需求并发送，后端将实时流式输出独立源码文件并在本区域渲染预览。
                </div>
              </div>
            ) : (
              <>
                {tab === "preview" && (
                  <div className="flex-1 flex justify-center items-stretch overflow-hidden p-3 lg:p-4 bg-[#090c11] min-h-0">
                    <iframe
                      key={`${project.id}-${currentVersion}-${reloadKey}`}
                      srcDoc={srcDoc}
                      title={project.name}
                      sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
                      className={`h-full rounded-xl border border-white/[0.08] bg-[#0b0e14] transition-[width] duration-200 ${
                        viewport === "mobile" ? "w-[390px]" : "w-full"
                      }`}
                    />
                  </div>
                )}

                {tab === "code" && (
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2 bg-[#0e1118] gap-2 overflow-x-auto shrink-0">
                      <div className="flex items-center gap-1.5">
                        {fileKeys.map((fk) => (
                          <button
                            key={fk}
                            onClick={() => setSelectedFile(fk)}
                            className={`rounded px-2.5 py-1 font-mono text-[11px] whitespace-nowrap cursor-pointer ${
                              selectedFile === fk
                                ? "bg-white/[0.1] text-slate-100"
                                : "text-slate-500 hover:text-slate-300"
                            }`}
                          >
                            {fk}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={handleCopy}
                        className="shrink-0 inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/[0.05] cursor-pointer"
                      >
                        {copied ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copied ? "已复制" : "复制"}
                      </button>
                    </div>
                    <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-300 bg-[#0b0e14]">
                      {selectedFile ? currentSnap.files[selectedFile] : ""}
                    </pre>
                  </div>
                )}

                {tab === "history" && (
                  <div className="flex-1 overflow-y-auto p-4 min-h-0">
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
                                {snap.engine === "live" && (
                                  <span className="font-mono text-[10px] text-emerald-300">
                                    Live
                                  </span>
                                )}
                                {isCurrent && (
                                  <span className="text-[10px] text-sky-300">当前</span>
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
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
