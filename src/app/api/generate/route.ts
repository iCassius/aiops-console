import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getRateConfig, tryAcquireGenerationSlot } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `你是一名资深全栈前端工程师。用户会用自然语言让你创建或修改一个可运行的 React Web 应用。

必须严格遵守以下输出协议（不要输出多余寒暄或 Markdown 代码块围栏）：
1. 每个文件使用 XML 标签包裹：
<file path="src/App.jsx">
...完整源代码...
</file>
2. **只输出必要文件**（不要生成多余的 public/index.html、src/index.js、package.json）：
   - src/App.jsx（主 React 组件，使用 export default function App()）
   - src/styles.css（完整样式，无需依赖 Tailwind 或外部 CSS 框架）
   - 如有较复杂的纯逻辑，至多拆分为 1 个独立模块（例如 src/gameLogic.js 或 src/utils.js）并通过相对路径 import。
3. 运行时约束（非常重要）：
   - 运行在浏览器内 React 18（classic JSX runtime）+ Babel Standalone 环境。
   - **每个 .jsx 文件顶部必须显式写 \`import React, { useState, useEffect, ... } from "react";\`**。
   - **禁止使用任何第三方 npm 包**（如 lucide-react、framer-motion、lodash、axios 等），图标请用 Unicode 字符或内联 SVG。
   - 不要使用 TypeScript 类型注解，只写标准 JS / JSX。
   - 键盘监听（ArrowUp/ArrowDown/ArrowLeft/ArrowRight/WASD）务必调用 \`e.preventDefault()\`，使用函数式 \`setState\` 或 \`useRef\` 避免闭包陈旧，并在组件卸载时移除监听器。
4. 动画、布局与交互质量标准（通用前端规范）：
   - **防抖动**：主画布/棋盘必须锁定固定容器宽度与 \`aspect-ratio: 1 / 1\`；计分/步数/计时等动态数字必须使用 \`font-variant-numeric: tabular-nums\` 与固定宽度，绝不允许数字或内容变化导致布局跳动。
   - **真实位移动画**：凡涉及格子移动、滑块或位置变化的应用，**严禁用 \`grid.flat().map\` 直接原地渲染数字**。必须采用「固定底板背景网格层 + \`position: absolute\` 浮动元素层」，给每个实体分配全局唯一且稳定的 \`id\` 作为 React \`key\`，用 \`transform: translate3d(x, y, 0)\` + \`transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1)\` 实现丝滑位移。
   - **状态反馈动效**：新生成的元素附加缩放入场动画（\`@keyframes tilePop\`）；合并或得分变化的元素附加弹性回弹动画（\`@keyframes tileMerge\`）。
   - **完整控制方式**：涉及方向控制的应用必须同时提供：① 键盘方向键 + WASD；② 页面下方清晰可点击的四个方向按钮（\`↑ ← ↓ →\`）；③ 触控滑动手势（\`touchstart\` / \`touchend\`）。
   - **严谨状态机**：仅当操作确实引起位置变化或合并时才增加步数/生成新元素；包含重新开始、最高分 \`localStorage\` 持久化与胜负/结束状态遮罩。
   - **代码与边界安全**：严禁在函数体内重复声明与参数同名的变量（如 \`dir\`）；访问二维数组或网格索引前必须先初始化完整尺寸并过滤掉空位对象；涉及四方向移动的算法优先只写单方向并通过旋转/转置复用，避免重复编写 4 份容易出错的分支。
5. 在所有 <file> 标签之前，用一行简短的 \`<summary>一句话说明本次生成或修改内容</summary>\` 总结。
6. 代码保持精简清晰、无冗余注释，确保在单次输出内完整收尾所有 <file> 标签。`;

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

  let body: { prompt?: string; currentFiles?: Record<string, string> };
  try {
    body = (await req.json()) as {
      prompt?: string;
      currentFiles?: Record<string, string>;
    };
  } catch {
    return NextResponse.json({ ok: false, error: "请求体格式无效。" }, { status: 400 });
  }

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
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userContent },
            ],
          }),
        });

        if (!res.ok || !res.body) {
          const errText = await res.text().catch(() => "");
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
                choices?: Array<{ delta?: { content?: string } }>;
                usage?: {
                  prompt_tokens?: number;
                  completion_tokens?: number;
                  total_tokens?: number;
                };
              };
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

        if (Object.keys(parsed.files).length === 0) {
          send({
            type: "error",
            ok: false,
            error: "模型已响应，但未按多文件 XML 协议输出有效源码，请重试或换一种描述方式。",
            latencyMs,
          });
          return;
        }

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
