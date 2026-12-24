"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Play, Send } from "lucide-react";
import type {
  ChatMessage,
  CopilotMode,
  LlmMode,
  OpsActionCard,
} from "@/types/cluster";

interface CopilotSidebarProps {
  messages: ChatMessage[];
  copilotMode: CopilotMode;
  onChangeMode: (mode: CopilotMode) => void;
  onSend: (text: string) => void;
  onExecuteCard: (messageId: string, card: OpsActionCard) => void;
  sending: boolean;
  llmMode: LlmMode;
  llmModel: string;
}

const QUICK_PROMPTS = [
  "集群状态",
  "分析告警",
  "回滚网关",
  "一键自愈",
];

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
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

function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1 text-[12px] leading-relaxed text-slate-300">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex gap-1.5 pl-1">
              <span className="text-slate-500">·</span>
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export default function CopilotSidebar({
  messages,
  copilotMode,
  onChangeMode,
  onSend,
  onExecuteCard,
  sending,
  llmMode,
  llmModel,
}: CopilotSidebarProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    onSend(input.trim());
    setInput("");
  };

  return (
    <aside className="flex flex-col h-[420px] lg:h-[calc(100vh-3.25rem)] w-full lg:w-[360px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0e1118]">
      {/* 头部 */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
        <div>
          <div className="text-xs font-medium text-slate-100">运维助手</div>
          <div className="text-[11px] text-slate-500">
            {llmMode === "live" ? llmModel : "内置模拟引擎"}
          </div>
        </div>

        <div className="flex rounded-md border border-white/[0.08] bg-[#0b0e14] p-0.5 text-[11px]">
          <button
            onClick={() => onChangeMode("confirm")}
            className={`rounded px-2 py-0.5 transition-colors cursor-pointer ${
              copilotMode === "confirm"
                ? "bg-white/[0.1] text-slate-100"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            确认
          </button>
          <button
            onClick={() => onChangeMode("auto")}
            className={`rounded px-2 py-0.5 transition-colors cursor-pointer ${
              copilotMode === "auto"
                ? "bg-white/[0.1] text-slate-100"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            自动
          </button>
        </div>
      </div>

      {/* 对话列表 */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`flex flex-col anim-msg ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`rounded-lg px-3 py-2 text-xs max-w-[92%] ${
                  isUser
                    ? "bg-white/[0.08] text-slate-100"
                    : "w-full bg-[#131720] border border-white/[0.06] text-slate-300"
                }`}
              >
                {isUser ? (
                  <div className="leading-relaxed">{msg.content}</div>
                ) : (
                  <SimpleMarkdown content={msg.content} />
                )}

                {!isUser && msg.actions && msg.actions.length > 0 && (
                  <div className="mt-2.5 space-y-2 border-t border-white/[0.06] pt-2">
                    {msg.actions.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-md border border-white/[0.08] bg-[#0b0e14] p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-200">
                            {act.title}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {act.risk}
                          </span>
                        </div>
                        {act.command && (
                          <div className="font-mono text-[10px] text-slate-400 truncate">
                            $ {act.command}
                          </div>
                        )}
                        {act.executed ? (
                          <div className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                            <Check className="h-3 w-3" />
                            {act.executionResult || "已执行"}
                          </div>
                        ) : (
                          <button
                            onClick={() => onExecuteCard(msg.id, act)}
                            className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
                          >
                            <Play className="h-2.5 w-2.5" />
                            执行
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            分析中...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* 快捷指令 + 输入框 */}
      <div className="border-t border-white/[0.07] p-3 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              disabled={sending}
              onClick={() => onSend(qp)}
              className="rounded-md border border-white/[0.08] px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {qp}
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
            placeholder="输入指令，如：扩容 order-service 到 5 副本"
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-600 outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="text-slate-400 hover:text-slate-100 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
}
