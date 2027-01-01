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

interface StreamResult {
  text: string;
  reasoning: string;
  finishReason: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

async function callUpstreamStream(params: {
  endpoint: string;
  headers: Record<string, string>;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxTokens: number;
  temperature: number;
  frequencyPenalty?: number;
  enableThinking: boolean;
  signal: AbortSignal;
  onDelta?: (delta: string) => void;
  onReasoning?: (delta: string) => void;
}): Promise<StreamResult> {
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
      chat_template_kwargs: { enable_thinking: params.enableThinking },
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
  let reasoning = "";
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
            delta?: { content?: string; reasoning_content?: string };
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
        const reasoningDelta = chunk.choices?.[0]?.delta?.reasoning_content;
        if (reasoningDelta) {
          reasoning += reasoningDelta;
          params.onReasoning?.(reasoningDelta);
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

  return { text, reasoning, finishReason, promptTokens, completionTokens, totalTokens };
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const model = (process.env.LLM_MODEL || "").trim();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 240000);
  const codeMaxTokens = Number(process.env.LLM_CODE_MAX_TOKENS || 12288);
  const cssMaxTokens = Number(process.env.LLM_CSS_MAX_TOKENS || 6144);
  const planMaxTokens = Number(process.env.LLM_PLAN_MAX_TOKENS || 2048);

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

  // 分阶段动态思考（Adaptive Thinking）+ 思考超限无感降级 + 正文自动续写（Auto-Continue）
  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      const abortCtrl = new AbortController();
      const timeoutTimer = setTimeout(() => abortCtrl.abort(), timeoutMs);
      let totalChars = 0;
      let totalReasoningChars = 0;
      let totalPromptTok = 0;
      let totalCompletionTok = 0;
      let totalTok = 0;
      let continueCount = 0;
      let fallbackDirectCount = 0;

      let pendingDelta = "";
      let pendingReasoning = "";
      let lastPushAt = 0;
      let lastReasoningPushAt = 0;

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
        send({ type: "delta", text, chars: totalChars, elapsedMs: Date.now() - startedAt });
      };

      const flushReasoning = () => {
        if (!pendingReasoning) return;
        const text = pendingReasoning;
        pendingReasoning = "";
        send({
          type: "reasoning",
          text,
          reasoningChars: totalReasoningChars,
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

      const pushReasoning = (chunk: string) => {
        totalReasoningChars += chunk.length;
        pendingReasoning += chunk;
        const now = Date.now();
        if (now - lastReasoningPushAt >= 160) {
          lastReasoningPushAt = now;
          flushReasoning();
        }
      };

      const heartbeat = setInterval(() => {
        if (pendingReasoning) flushReasoning();
        if (pendingDelta) flushDelta();
        else {
          send({ type: "progress", chars: totalChars, elapsedMs: Date.now() - startedAt });
        }
      }, 2500);

      appendServerAudit("generate_start", {
        ip,
        ua: (req.headers.get("user-agent") || "").slice(0, 140),
        model,
        mode: "adaptive-thinking-multiturn",
        isIteration,
        isCustomPrompt: Boolean(customSys),
        prompt: prompt.slice(0, 300),
      });

      send({ type: "start", model, mode: "adaptive-thinking", remainingToday: slot.remainingToday });

      try {
        // ========== 阶段 1：Plan 规划（开启思考，把结构与几何关系先想清楚） ==========
        send({ type: "status", message: "阶段 1/2：开启思考规划文件结构..." });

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
          maxTokens: planMaxTokens,
          temperature: 0.2,
          enableThinking: true,
          signal: abortCtrl.signal,
          onReasoning: pushReasoning,
        });
        flushReasoning();

        totalPromptTok += planRes.promptTokens;
        totalCompletionTok += planRes.completionTokens;
        totalTok += planRes.totalTokens;

        const plan = parsePlan(planRes.text, prompt);
        const generatedFiles: Record<string, string> = isIteration
          ? { ...existingFilesMap }
          : {};

        send({
          type: "plan",
          summary: plan.summary,
          files: plan.files.map((f) => f.path),
        });

        // ========== 阶段 2：逐文件生成（逻辑/组件开启思考，纯 CSS 关闭思考加速） ==========
        for (let idx = 0; idx < plan.files.length; idx++) {
          const target = plan.files[idx];
          const isCss = target.path.endsWith(".css");
          const useThinking = !isCss;
          const fileMaxTokens = isCss ? cssMaxTokens : codeMaxTokens;

          send({
            type: "file_start",
            path: target.path,
            index: idx,
            total: plan.files.length,
            thinking: useThinking,
          });
          send({
            type: "status",
            message: useThinking
              ? `正在思考并编写 ${target.path}...`
              : `正在快速生成 ${target.path}...`,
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

          const baseMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
            { role: "system", content: fileSystemPrompt },
            { role: "user", content: fileUserPrompt },
          ];

          let fileRes = await callUpstreamStream({
            endpoint,
            headers,
            model,
            messages: baseMessages,
            maxTokens: fileMaxTokens,
            temperature: useThinking ? 0.25 : 0.2,
            frequencyPenalty: 0.12,
            enableThinking: useThinking,
            signal: abortCtrl.signal,
            onReasoning: useThinking ? pushReasoning : undefined,
            onDelta: pushText,
          });
          flushReasoning();
          flushDelta();

          totalPromptTok += fileRes.promptTokens;
          totalCompletionTok += fileRes.completionTokens;
          totalTok += fileRes.totalTokens;

          // 保险 1：如果思考烧光了预算且正文为空/极短，自动携带思考要点降级直出 1 次
          if (
            useThinking &&
            fileRes.finishReason === "length" &&
            fileRes.text.trim().length < 80
          ) {
            fallbackDirectCount += 1;
            send({
              type: "status",
              message: `${target.path} 思考超限，已自动切换直出模式生成代码...`,
            });
            const thoughtHint = fileRes.reasoning.slice(-1800).trim();
            fileRes = await callUpstreamStream({
              endpoint,
              headers,
              model,
              messages: [
                { role: "system", content: fileSystemPrompt },
                {
                  role: "user",
                  content: thoughtHint
                    ? `${fileUserPrompt}\n\n参考你刚才的思考要点（直接写代码，不要再展开分析）：\n${thoughtHint}`
                    : fileUserPrompt,
                },
              ],
              maxTokens: codeMaxTokens,
              temperature: 0.25,
              frequencyPenalty: 0.15,
              enableThinking: false,
              signal: abortCtrl.signal,
              onDelta: pushText,
            });
            flushDelta();
            totalPromptTok += fileRes.promptTokens;
            totalCompletionTok += fileRes.completionTokens;
            totalTok += fileRes.totalTokens;
          }

          // 保险 2：如果正文代码写了一半被截断，自动续写最多 2 次并无感拼接
          let accumulated = fileRes.text;
          let lastFinish = fileRes.finishReason;
          let rounds = 0;
          while (lastFinish === "length" && accumulated.trim().length >= 80 && rounds < 2) {
            rounds += 1;
            continueCount += 1;
            send({
              type: "status",
              message: `${target.path} 正在自动续写第 ${rounds}/2 轮...`,
            });
            const contRes = await callUpstreamStream({
              endpoint,
              headers,
              model,
              messages: [
                { role: "system", content: fileSystemPrompt },
                { role: "user", content: fileUserPrompt },
                { role: "assistant", content: accumulated },
                {
                  role: "user",
                  content:
                    "上一段代码被截断了。请严格从中断处继续输出剩余代码，不要重复任何已输出内容，也不要输出解释或围栏，直到文件完整收尾。",
                },
              ],
              maxTokens: cssMaxTokens,
              temperature: 0.2,
              frequencyPenalty: 0.15,
              enableThinking: false,
              signal: abortCtrl.signal,
              onDelta: pushText,
            });
            flushDelta();
            totalPromptTok += contRes.promptTokens;
            totalCompletionTok += contRes.completionTokens;
            totalTok += contRes.totalTokens;
            accumulated += contRes.text;
            lastFinish = contRes.finishReason;
          }

          const cleanCode = stripCodeFences(accumulated);
          if (!cleanCode) {
            throw new Error(`文件 ${target.path} 生成为空，请重试。`);
          }
          if (lastFinish === "length") {
            throw new Error(`文件 ${target.path} 经自动续写后仍未完整闭合，请重试或简化描述。`);
          }

          generatedFiles[target.path] = cleanCode;
          send({ type: "file_done", path: target.path, chars: cleanCode.length });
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
          mode: "adaptive-thinking-multiturn",
          latencyMs,
          tokens: totalTok || Math.ceil((totalChars + totalReasoningChars) / 3.5),
          reasoningChars: totalReasoningChars,
          fallbackDirectCount,
          continueCount,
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
            total: totalTok || Math.ceil((totalChars + totalReasoningChars) / 3.5),
          },
          remainingToday: slot.remainingToday,
        });
      } catch (err) {
        flushReasoning();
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
          fallbackDirectCount,
          continueCount,
          reason: msg.slice(0, 200),
        });

        send({ type: "error", ok: false, error: msg, latencyMs });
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
