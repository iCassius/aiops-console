import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getRateConfig, tryAcquireGenerationSlot } from "@/lib/rate-limit";
import { DEFAULT_SYSTEM_PROMPT, MAX_SYSTEM_PROMPT_CHARS } from "@/lib/default-prompt";
import { appendServerAudit } from "@/lib/audit-log";

export const dynamic = "force-dynamic";

interface PlanItem {
  path: string;
  purpose: string;
}

interface PlanResult {
  summary: string;
  files: PlanItem[];
}

function stripCodeFences(raw: string): string {
  let text = raw.trim();
  // 剥离模型偶尔包裹的 <file> 标签
  const xmlMatch = text.match(/<file\s+path=["'][^"']+["']\s*>([\s\S]*?)<\/file>/i);
  if (xmlMatch?.[1]) {
    text = xmlMatch[1].trim();
  }
  text = text.replace(/^```[a-zA-Z0-9_-]*\r?\n/, "").replace(/\r?\n```$/, "").trim();
  return text;
}

function sanitizePlanPath(p: string): string {
  return p.trim().replace(/^\.?\//, "").replace(/\.\./g, "");
}

function parsePlan(raw: string, fallbackPrompt: string): PlanResult {
  const defaultPlan: PlanResult = {
    summary: `按需求生成：${fallbackPrompt.slice(0, 40)}`,
    files: [
      { path: "src/App.jsx", purpose: "主 React 组件与完整交互逻辑" },
      { path: "src/styles.css", purpose: "完整样式、布局与过渡动画" },
    ],
  };
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return defaultPlan;
    const parsed = JSON.parse(match[0]) as {
      summary?: string;
      files?: Array<{ path?: string; purpose?: string }>;
    };
    const items: PlanItem[] = [];
    const seen = new Set<string>();
    for (const f of parsed.files || []) {
      const p = sanitizePlanPath(f.path || "");
      if (!p || seen.has(p)) continue;
      if (/^(public\/index\.html|index\.html|package\.json|src\/index\.js|src\/main\.jsx)$/i.test(p)) {
        continue;
      }
      if (!/\.(jsx|js|css)$/i.test(p)) continue;
      seen.add(p);
      items.push({ path: p, purpose: (f.purpose || "").slice(0, 120) });
      if (items.length >= 3) break;
    }
    if (!items.some((i) => i.path === "src/App.jsx" || i.path.endsWith(".jsx"))) {
      items.unshift({ path: "src/App.jsx", purpose: "主 React 组件与完整交互逻辑" });
    }
    if (!items.some((i) => i.path.endsWith(".css"))) {
      items.push({ path: "src/styles.css", purpose: "完整样式、布局与过渡动画" });
    }
    // 排序：逻辑 .js 文件优先 → .jsx → .css 最后（确保 CSS 精确匹配组件类名）
    items.sort((a, b) => {
      const rank = (p: string) => (p.endsWith(".js") ? 0 : p.endsWith(".jsx") ? 1 : 2);
      return rank(a.path) - rank(b.path);
    });
    return {
      summary: (parsed.summary || defaultPlan.summary).slice(0, 140),
      files: items.slice(0, 3),
    };
  } catch {
    return defaultPlan;
  }
}

async function callUpstreamStream(params: {
  endpoint: string;
  headers: Record<string, string>;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxTokens: number;
  temperature: number;
  frequencyPenalty?: number;
  signal: AbortSignal;
  onDelta?: (delta: string) => void;
}): Promise<{
  text: string;
  finishReason: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}> {
  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: params.headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      temperature: params.temperature,
      ...(typeof params.frequencyPenalty === "number"
        ? { frequency_penalty: params.frequencyPenalty }
        : {}),
      max_tokens: params.maxTokens,
      chat_template_kwargs: { enable_thinking: false },
      stream: true,
      stream_options: { include_usage: true },
      messages: params.messages,
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}：${errText.slice(0, 180) || "上游推理异常"}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let finishReason = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;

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
          text += delta;
          params.onDelta?.(delta);
        }
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
          completionTokens = chunk.usage.completion_tokens ?? completionTokens;
          totalTokens = chunk.usage.total_tokens ?? totalTokens;
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }

  return { text, finishReason, promptTokens, completionTokens, totalTokens };
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const model = (process.env.LLM_MODEL || "").trim();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 210000);
  const perFileMaxTokens = Number(process.env.LLM_FILE_MAX_TOKENS || 6144);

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

  const existingFilesMap = body.currentFiles || {};
  const existingKeys = Object.keys(existingFilesMap);
  const isIteration = existingKeys.length > 0;

  const endpoint = baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const encoder = new TextEncoder();

  // 方案二：分阶段多轮生成（Plan → 逐文件流式生成），彻底杜绝单轮输出过长截断
  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      const abortCtrl = new AbortController();
      const timeoutTimer = setTimeout(() => abortCtrl.abort(), timeoutMs);
      let totalChars = 0;
      let totalPromptTok = 0;
      let totalCompletionTok = 0;
      let totalTok = 0;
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
          chars: totalChars,
          elapsedMs: Date.now() - startedAt,
        });
      };

      const pushText = (chunk: string) => {
        totalChars += chunk.length;
        pendingDelta += chunk;
        const now = Date.now();
        if (now - lastPushAt >= 160) {
          lastPushAt = now;
          flushDelta();
        }
      };

      const heartbeat = setInterval(() => {
        if (pendingDelta) flushDelta();
        else {
          send({
            type: "progress",
            chars: totalChars,
            elapsedMs: Date.now() - startedAt,
          });
        }
      }, 2500);

      appendServerAudit("generate_start", {
        ip,
        ua: (req.headers.get("user-agent") || "").slice(0, 140),
        model,
        mode: "plan-then-file",
        isIteration,
        isCustomPrompt: Boolean(customSys),
        prompt: prompt.slice(0, 300),
      });

      send({ type: "start", model, mode: "multi-turn", remainingToday: slot.remainingToday });

      try {
        // ========== 阶段 1：规划文件清单 ==========
        const planSys = `你是前端架构师。只输出合法 JSON，不要 Markdown 代码块或任何解释。
格式：
{"summary":"一句话说明本次创建或修改内容","files":[{"path":"src/App.jsx","purpose":"职责"},{"path":"src/styles.css","purpose":"职责"}]}
约束：
- 最多输出 3 个文件（优先只用 src/App.jsx 和 src/styles.css；仅在逻辑非常复杂时才额外拆分 src/gameLogic.js）。
- 禁止包含 public/index.html、index.html、src/index.js、package.json。`;

        const planUser = isIteration
          ? `现有文件：${existingKeys.join(", ")}\n用户修改需求：${prompt}\n请列出本次需要重新输出的文件清单（未改动的文件可省略，默认保留）。`
          : `用户需求：${prompt}\n请规划需要创建的最小文件清单。`;

        const planRes = await callUpstreamStream({
          endpoint,
          headers,
          model,
          messages: [
            { role: "system", content: planSys },
            { role: "user", content: planUser },
          ],
          maxTokens: 600,
          temperature: 0.1,
          signal: abortCtrl.signal,
        });

        totalPromptTok += planRes.promptTokens;
        totalCompletionTok += planRes.completionTokens;
        totalTok += planRes.totalTokens;

        const plan = parsePlan(planRes.text, prompt);
        // 迭代模式下先继承现有文件，只覆盖本轮计划修改的文件
        const generatedFiles: Record<string, string> = isIteration
          ? { ...existingFilesMap }
          : {};

        send({
          type: "plan",
          summary: plan.summary,
          files: plan.files.map((f) => f.path),
        });

        // ========== 阶段 2：逐文件独立流式生成 ==========
        for (let idx = 0; idx < plan.files.length; idx++) {
          const target = plan.files[idx];
          send({
            type: "file_start",
            path: target.path,
            index: idx,
            total: plan.files.length,
          });
          pushText(`\n\n// ===== [${idx + 1}/${plan.files.length}] ${target.path} =====\n`);

          const contextBlocks = Object.entries(generatedFiles)
            .filter(([p]) => p !== target.path)
            .map(([p, c]) => `<existing path="${p}">\n${c.slice(0, 6000)}\n</existing>`)
            .join("\n\n");

          const currentSelf = existingFilesMap[target.path]
            ? `\n\n该文件当前内容：\n<current path="${target.path}">\n${existingFilesMap[target.path]}\n</current>`
            : "";

          const fileSystemPrompt = `${activeSystemPrompt}

【当前任务切换为单文件模式】
这一次你只需要输出文件 \`${target.path}\` 的完整纯代码。
- 不要输出 <summary> 或 <file> 标签，不要输出 \`\`\` 围栏，不要输出任何解释文字。
- 直接从第一行代码开始输出，保证完整收尾。`;

          const fileUserPrompt = `总体需求：${prompt}
规划说明：${plan.summary}
全部文件清单：${plan.files.map((f) => `${f.path}(${f.purpose})`).join("、")}
${contextBlocks ? `\n相关文件上下文（请严格保持导出函数名、import 路径与 CSS 类名一致）：\n${contextBlocks}` : ""}${currentSelf}

请现在直接输出 \`${target.path}\` 的完整纯代码：`;

          const fileRes = await callUpstreamStream({
            endpoint,
            headers,
            model,
            messages: [
              { role: "system", content: fileSystemPrompt },
              { role: "user", content: fileUserPrompt },
            ],
            maxTokens: perFileMaxTokens,
            temperature: 0.3,
            frequencyPenalty: 0.15,
            signal: abortCtrl.signal,
            onDelta: pushText,
          });
          flushDelta();

          totalPromptTok += fileRes.promptTokens;
          totalCompletionTok += fileRes.completionTokens;
          totalTok += fileRes.totalTokens;

          const cleanCode = stripCodeFences(fileRes.text);
          if (!cleanCode) {
            throw new Error(`文件 ${target.path} 生成为空，请重试。`);
          }
          if (fileRes.finishReason === "length") {
            appendServerAudit("generate_error", {
              ip,
              latencyMs: Date.now() - startedAt,
              reason: "file_truncated",
              file: target.path,
            });
            throw new Error(`文件 ${target.path} 输出达到长度上限被截断，请重试或简化描述。`);
          }

          generatedFiles[target.path] = cleanCode;
          send({
            type: "file_done",
            path: target.path,
            chars: cleanCode.length,
          });
        }

        const latencyMs = Date.now() - startedAt;
        const finalKeys = Object.keys(generatedFiles);
        const hasEntry = finalKeys.some(
          (k) => /\.(jsx|tsx)$/i.test(k) || k.endsWith(".html")
        );
        if (!hasEntry) {
          throw new Error(`缺少入口组件文件（仅解析到：${finalKeys.join("、") || "无"}）。`);
        }

        appendServerAudit("generate_done", {
          ip,
          model,
          mode: "plan-then-file",
          latencyMs,
          tokens: totalTok || Math.ceil(totalChars / 3.5),
          files: finalKeys,
          summary: plan.summary,
        });

        send({
          type: "done",
          ok: true,
          engine: "live",
          model,
          summary: plan.summary,
          files: generatedFiles,
          latencyMs,
          tokens: {
            prompt: totalPromptTok,
            completion: totalCompletionTok,
            total: totalTok || Math.ceil(totalChars / 3.5),
          },
          remainingToday: slot.remainingToday,
        });
      } catch (err) {
        flushDelta();
        const latencyMs = Date.now() - startedAt;
        const isAbort = err instanceof Error && err.name === "AbortError";
        const msg = isAbort
          ? `模型生成超时（>${Math.round(timeoutMs / 1000)}s），请重试。`
          : err instanceof Error
            ? err.message
            : String(err);

        appendServerAudit("generate_error", {
          ip,
          latencyMs,
          reason: msg.slice(0, 200),
        });

        send({
          type: "error",
          ok: false,
          error: msg,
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
