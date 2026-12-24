"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import type { LlmOverrideConfig } from "@/types/cluster";
import { testBrowserLlmConnection } from "@/lib/client-llm";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: LlmOverrideConfig;
  onSave: (cfg: LlmOverrideConfig) => void;
}

export default function SettingsModal({
  open,
  onClose,
  config,
  onSave,
}: SettingsModalProps) {
  const [baseUrl, setBaseUrl] = useState(config.baseUrl || "");
  const [apiKey, setApiKey] = useState(config.apiKey || "");
  const [model, setModel] = useState(config.model || "gpt-4o-mini");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testBrowserLlmConnection({ baseUrl, apiKey, model });
    setTestResult(res);
    setTesting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 anim-fade">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#12161f] shadow-2xl overflow-hidden anim-modal">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-medium text-slate-100">LLM API 设置</h2>
            <p className="text-[11px] text-slate-500">
              留空时自动使用内置模拟引擎（仅保存在浏览器本地）
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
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
      </div>
    </div>
  );
}
