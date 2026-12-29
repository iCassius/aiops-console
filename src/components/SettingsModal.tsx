"use client";

import { useEffect, useState } from "react";
import { Loader2, RotateCcw, X } from "lucide-react";
import type { LlmOverrideConfig } from "@/types/cluster";
import { testBrowserLlmConnection } from "@/lib/client-llm";
import { DEFAULT_SYSTEM_PROMPT, MAX_SYSTEM_PROMPT_CHARS } from "@/lib/default-prompt";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: LlmOverrideConfig;
  onSave: (cfg: LlmOverrideConfig) => void;
  systemPrompt: string;
  onSaveSystemPrompt: (prompt: string) => void;
}

type ModalTab = "prompt" | "llm";

export default function SettingsModal({
  open,
  onClose,
  config,
  onSave,
  systemPrompt,
  onSaveSystemPrompt,
}: SettingsModalProps) {
  const [tab, setTab] = useState<ModalTab>("prompt");
  const [baseUrl, setBaseUrl] = useState(config.baseUrl || "");
  const [apiKey, setApiKey] = useState(config.apiKey || "");
  const [model, setModel] = useState(config.model || "gpt-4o-mini");
  const [promptDraft, setPromptDraft] = useState(systemPrompt || DEFAULT_SYSTEM_PROMPT);
  const [testing, setTesting] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [promptMsg, setPromptMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setPromptDraft(systemPrompt || DEFAULT_SYSTEM_PROMPT);
      setBaseUrl(config.baseUrl || "");
      setApiKey(config.apiKey || "");
      setModel(config.model || "gpt-4o-mini");
      setPromptMsg(null);
      setTestResult(null);
    }
  }, [open, systemPrompt, config]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testBrowserLlmConnection({ baseUrl, apiKey, model });
    setTestResult(res);
    setTesting(false);
  };

  const handleSavePrompt = async () => {
    const trimmed = promptDraft.trim();
    if (!trimmed) {
      setPromptMsg({ ok: false, text: "提示词不能为空。" });
      return;
    }
    if (trimmed.length > MAX_SYSTEM_PROMPT_CHARS) {
      setPromptMsg({
        ok: false,
        text: `超过最大长度限制（${MAX_SYSTEM_PROMPT_CHARS} 字符）。`,
      });
      return;
    }

    setSavingPrompt(true);
    setPromptMsg(null);
    onSaveSystemPrompt(trimmed);

    try {
      const res = await fetch("/api/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        setPromptMsg({
          ok: true,
          text: data.message || "已保存并记录至服务端。",
        });
      } else {
        setPromptMsg({
          ok: false,
          text: data.error || "已本地生效，但服务端记录失败。",
        });
      }
    } catch {
      setPromptMsg({
        ok: true,
        text: "已保存在当前浏览器生效（服务端审计暂不可达）。",
      });
    } finally {
      setSavingPrompt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 anim-fade">
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#12161f] shadow-2xl overflow-hidden anim-modal flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3 shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-medium text-slate-100">设置</h2>
            <div className="flex gap-3 text-xs">
              <button
                onClick={() => setTab("prompt")}
                className={`py-1 border-b transition-colors cursor-pointer ${
                  tab === "prompt"
                    ? "border-slate-200 text-slate-100"
                    : "border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                预置提示词
              </button>
              <button
                onClick={() => setTab("llm")}
                className={`py-1 border-b transition-colors cursor-pointer ${
                  tab === "llm"
                    ? "border-slate-200 text-slate-100"
                    : "border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                运维 LLM 接口
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === "prompt" ? (
          <>
            <div className="p-5 space-y-3 text-xs flex-1 overflow-y-auto min-h-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400">
                  修改仅对当前浏览器生效，并会追加记录到服务端审计日志（不会覆盖其他访客的默认配置）。
                </p>
                <span className="font-mono text-[10px] text-slate-500 shrink-0">
                  {promptDraft.length}/{MAX_SYSTEM_PROMPT_CHARS}
                </span>
              </div>

              <textarea
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                rows={15}
                spellCheck={false}
                className="w-full rounded-lg border border-white/10 bg-[#0b0e14] p-3 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-white/25 outline-none resize-y"
              />

              {promptMsg && (
                <div
                  className={`rounded-md border px-3 py-2 text-[11px] ${
                    promptMsg.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {promptMsg.text}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3 shrink-0">
              <button
                onClick={() => {
                  setPromptDraft(DEFAULT_SYSTEM_PROMPT);
                  setPromptMsg(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/[0.05] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                恢复默认
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={onClose}
                  className="rounded-md px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  关闭
                </button>
                <button
                  disabled={savingPrompt}
                  onClick={handleSavePrompt}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-900 hover:bg-white disabled:opacity-50 cursor-pointer"
                >
                  {savingPrompt && <Loader2 className="h-3 w-3 animate-spin" />}
                  提交并记录
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[11px] text-slate-500">
                仅用于左侧「AIOps 集群运维」模拟项目；留空时自动使用内置规则引擎。
              </p>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Base URL (OpenAI Compatible)
                </label>
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8000/v1"
                  className="w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/25 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  API Key（可选）
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/25 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Model
                </label>
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gpt-4o-mini"
                  className="w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/25 outline-none"
                />
              </div>

              {testResult && (
                <div
                  className={`rounded-md border px-3 py-2 text-[11px] ${
                    testResult.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {testResult.message}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3">
              <button
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/[0.05] disabled:opacity-50 cursor-pointer"
              >
                {testing && <Loader2 className="h-3 w-3 animate-spin" />}
                测试连接
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={onClose}
                  className="rounded-md px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    onSave({ baseUrl, apiKey, model });
                    onClose();
                  }}
                  className="rounded-md bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-900 hover:bg-white cursor-pointer"
                >
                  保存
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
