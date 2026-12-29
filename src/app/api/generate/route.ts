import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getRateConfig, tryAcquireGenerationSlot } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `你是一名资深全栈前端工程师。用户会用自然语言让你创建或修改一个可运行的 React Web 应用。

必须严格遵守以下输出协议（不要输出多余寒暄或 Markdown 代码块围栏）：
1. 每个文件使用 XML 标签包裹：
<file path="src/App.jsx">
...完整源代码...
</file>
2. 至少输出以下独立源码文件：
   - src/App.jsx（主 React 组件，使用 export default function App()）
   - src/styles.css（完整样式，无需依赖 Tailwind 或外部 CSS 框架）
   - 如有较复杂的纯逻辑，请拆分到独立模块（例如 src/gameLogic.js 或 src/utils.js）并通过相对路径 import。
3. 运行时约束（非常重要）：
   - 运行在浏览器内 React 18（classic JSX runtime）+ Babel Standalone 环境。
   - **每个 .jsx 文件顶部必须显式写 \`import React, { useState, useEffect, ... } from "react";\`**。
   - **禁止使用任何第三方 npm 包**（如 lucide-react、framer-motion、lodash、axios 等），图标请用 Unicode 字符或内联 SVG。
   - 不要使用 TypeScript 类型注解，只写标准 JS / JSX。
   - 如果需要监听键盘方向键（ArrowUp/ArrowDown/ArrowLeft/ArrowRight），务必调用 \`e.preventDefault()\` 并确保在组件卸载时移除监听器。
   - 界面采用简洁精致的深色或浅色主题，居中美观，按钮清晰可用。
   - 保证所有状态和交互逻辑完整可运行（如游戏需包含计分、最高分 localStorage 持久化、重开与胜负判定）。
4. 在所有 <file> 标签之前，用一行简短的 \`<summary>一句话说明本次生成或修改内容</summary>\` 总结。`;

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
    // 清理模型偶尔包裹的 ``` 围栏
    content = content.replace(/^```[a-zA-Z0-9]*\r?\n/, "").replace(/\r?\n```$/, "").trim();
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
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 120000);
  const maxTokens = Number(process.env.LLM_MAX_TOKENS || 4096);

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

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const existingFiles = body.currentFiles && Object.keys(body.currentFiles).length > 0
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

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
    });

    const latencyMs = Date.now() - startedAt;
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          ok: false,
          error: `模型服务返回 HTTP ${res.status}：${errText.slice(0, 180) || "上游推理异常"}`,
          latencyMs,
        },
        { status: 502 }
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const raw = data?.choices?.[0]?.message?.content || "";
    const parsed = parseGeneratedOutput(raw);

    if (Object.keys(parsed.files).length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "模型已响应，但未按多文件 XML 协议输出有效源码，请重试或换一种描述方式。",
          latencyMs,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      engine: "live",
      model,
      summary: parsed.summary,
      files: parsed.files,
      latencyMs,
      tokens: {
        prompt: data.usage?.prompt_tokens ?? 0,
        completion: data.usage?.completion_tokens ?? 0,
        total: data.usage?.total_tokens ?? 0,
      },
      remainingToday: slot.remainingToday,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        error: isAbort
          ? `模型生成超时（>${Math.round(timeoutMs / 1000)}s），请重试。`
          : `无法连接本地模型推理服务（Strata）：${err instanceof Error ? err.message : String(err)}`,
        latencyMs,
      },
      { status: isAbort ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
    slot.release();
  }
}
