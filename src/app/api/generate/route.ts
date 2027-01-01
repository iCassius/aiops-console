import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getRateConfig, tryAcquireGenerationSlot } from "@/lib/rate-limit";
import { DEFAULT_SYSTEM_PROMPT, MAX_SYSTEM_PROMPT_CHARS } from "@/lib/default-prompt";
import { appendServerAudit } from "@/lib/audit-log";

export const dynamic = "force-dynamic";

function parseGeneratedOutput(raw: string): {
  summary: string;
  files: Record<string, string>;
} {
  const summaryMatch = raw.match(/<summary>([\s\S]*?)<\/summary>/i);
  const summary = summaryMatch?.[1]?.trim() || "已生成最新源码文件";

  const files: Record<string, string> = {};
  const fileRegex = /<file\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/file>/gi;
  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(raw)) !== null) {
    const filePath = match[1].trim().replace(/^\.?\//, "");
    let content = match[2].trim();
    content = content
      .replace(/^```[a-zA-Z0-9]*\r?\n/, "")
      .replace(/\r?\n```$/, "")
      .trim();
    if (filePath && content) {
      files[filePath] = content;
    }
  }
  return { summary, files };
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const model = (process.env.LLM_MODEL || "").trim();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 150000);
  const maxTokens = Number(process.env.LLM_MAX_TOKENS || 8192);

  if (!baseUrl || !model) {
    return NextResponse.json(
      { ok: false, error: "服务端尚未配置 LLM_BASE_URL 或 LLM_MODEL。" },
      { status: 503 }
    );
  }

  let body: {
    prompt?: string;
    currentFiles?: Record<string, string>;
    systemPrompt?: string;
  };
  try {
    body = (await req.json()) as {
      prompt?: string;
      currentFiles?: Record<string, string>;
      systemPrompt?: string;
    };
  } catch {
    return NextResponse.json({ ok: false, error: "请求体格式无效。" }, { status: 400 });
  }

  const customSys = (body.systemPrompt || "").trim();
  if (customSys.length > MAX_SYSTEM_PROMPT_CHARS) {
    return NextResponse.json(
      { ok: false, error: `系统提示词过长（最多 ${MAX_SYSTEM_PROMPT_CHARS} 字符）。` },
      { status: 400 }
    );
  }
  const activeSystemPrompt = customSys || DEFAULT_SYSTEM_PROMPT;

  const prompt = (body.prompt || "").trim();
  const cfg = getRateConfig();
  if (!prompt) {
    return NextResponse.json({ ok: false, error: "需求描述不能为空。" }, { status: 400 });
  }
  if (prompt.length > cfg.maxPromptChars) {
    return NextResponse.json(
      { ok: false, error: `需求描述过长（最多 ${cfg.maxPromptChars} 字符）。` },
      { status: 400 }
    );
  }

  const ip = getClientIp(req.headers);
  const slot = tryAcquireGenerationSlot(ip);
  if (!slot.ok) {
    return NextResponse.json(
      { ok: false, error: slot.message },
      {
        status: slot.status,
        headers: slot.retryAfterSec
          ? { "Retry-After": String(slot.retryAfterSec) }
          : undefined,
      }
    );
  }

  const existingFiles =
    body.currentFiles && Object.keys(body.currentFiles).length > 0
      ? Object.entries(body.currentFiles)
          .map(([p, c]) => `<file path="${p}">\n${c}\n</file>`)
          .join("\n\n")
      : "";

  const userContent = existingFiles
    ? `请基于以下现有项目源码，按用户新需求进行完整修改并重新输出需要保留和修改的所有文件：\n\n${existingFiles}\n\n用户修改需求：${prompt}`
    : `请从零创建一个全新的 React Web 应用项目：\n\n用户需求：${prompt}`;

  const endpoint = baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const encoder = new TextEncoder();

  // 使用 NDJSON 流式响应 + 首字节立即刷出 + 心跳保活，彻底避免 CDN 554 首字节超时
  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      const abortCtrl = new AbortController();
      const timeoutTimer = setTimeout(() => abortCtrl.abort(), timeoutMs);
      let fullText = "";
      let finishReason = "";
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;
      let pendingDelta = "";
      let lastPushAt = 0;

      const send = (obj: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          // client disconnected
        }
      };

      const flushDelta = () => {
        if (!pendingDelta) return;
        const text = pendingDelta;
        pendingDelta = "";
        send({
          type: "delta",
          text,
          chars: fullText.length,
          elapsedMs: Date.now() - startedAt,
        });
      };

      const heartbeat = setInterval(() => {
        if (pendingDelta) {
          flushDelta();
        } else {
          send({
            type: "progress",
            chars: fullText.length,
            elapsedMs: Date.now() - startedAt,
          });
        }
      }, 2500);

      // 立即返回首字节
      appendServerAudit("generate_start", {
        ip,
        ua: (req.headers.get("user-agent") || "").slice(0, 140),
        model,
        isIteration: Boolean(existingFiles),
        isCustomPrompt: Boolean(customSys),
        prompt: prompt.slice(0, 300),
      });
      send({ type: "start", model, remainingToday: slot.remainingToday });

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers,
          signal: abortCtrl.signal,
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: maxTokens,
            stream: true,
            stream_options: { include_usage: true },
            messages: [
              { role: "system", content: activeSystemPrompt },
              { role: "user", content: userContent },
            ],
          }),
        });

        if (!res.ok || !res.body) {
          const errText = await res.text().catch(() => "");
          appendServerAudit("generate_error", {
            ip,
            status: res.status,
            latencyMs: Date.now() - startedAt,
            reason: errText.slice(0, 200),
          });
          send({
            type: "error",
            ok: false,
            error: `模型服务返回 HTTP ${res.status}：${errText.slice(0, 180) || "上游推理异常"}`,
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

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
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const chunk = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: { content?: string };
                  finish_reason?: string | null;
                }>;
                usage?: {
                  prompt_tokens?: number;
                  completion_tokens?: number;
                  total_tokens?: number;
                };
              };
              if (chunk.choices?.[0]?.finish_reason) {
                finishReason = chunk.choices[0].finish_reason;
              }
              const delta = chunk.choices?.[0]?.delta?.content;
              if (delta) {
                fullText += delta;
                pendingDelta += delta;
                const now = Date.now();
                if (now - lastPushAt >= 160) {
                  lastPushAt = now;
                  flushDelta();
                }
              }
              if (chunk.usage) {
                promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
                completionTokens = chunk.usage.completion_tokens ?? completionTokens;
                totalTokens = chunk.usage.total_tokens ?? totalTokens;
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
        flushDelta();

        const latencyMs = Date.now() - startedAt;
        const parsed = parseGeneratedOutput(fullText);

        const fileKeys = Object.keys(parsed.files);
        const hasEntryFile = fileKeys.some(
          (k) => /\.(jsx|tsx)$/i.test(k) || k.endsWith(".html")
        );
        if (fileKeys.length === 0 || !hasEntryFile) {
          appendServerAudit("generate_error", {
            ip,
            latencyMs,
            finishReason,
            files: fileKeys,
            reason: fileKeys.length === 0 ? "empty_parsed_files" : "missing_entry_jsx",
            rawChars: fullText.length,
          });
          send({
            type: "error",
            ok: false,
            error:
              finishReason === "length"
                ? `模型输出达到长度上限被截断（仅解析到：${fileKeys.join("、") || "无"}），请重试或简化描述。`
                : `模型返回不完整（缺少 src/App.jsx 入口文件，仅解析到：${fileKeys.join("、") || "无"}），请重试。`,
            latencyMs,
          });
          return;
        }

        appendServerAudit("generate_done", {
          ip,
          model,
          latencyMs,
          tokens: totalTokens || Math.ceil(fullText.length / 3.5),
          files: Object.keys(parsed.files),
          summary: parsed.summary.slice(0, 160),
        });
        send({
          type: "done",
          ok: true,
          engine: "live",
          model,
          summary: parsed.summary,
          files: parsed.files,
          latencyMs,
          tokens: {
            prompt: promptTokens,
            completion: completionTokens,
            total: totalTokens || Math.ceil(fullText.length / 3.5),
          },
          remainingToday: slot.remainingToday,
        });
      } catch (err) {
        const latencyMs = Date.now() - startedAt;
        const isAbort = err instanceof Error && err.name === "AbortError";
        send({
          type: "error",
          ok: false,
          error: isAbort
            ? `模型生成超时（>${Math.round(timeoutMs / 1000)}s），请重试。`
            : `无法连接模型推理服务：${err instanceof Error ? err.message : String(err)}`,
          latencyMs,
        });
      } finally {
        clearInterval(heartbeat);
        clearTimeout(timeoutTimer);
        slot.release();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
