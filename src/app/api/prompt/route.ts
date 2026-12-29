import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_SYSTEM_PROMPT, MAX_SYSTEM_PROMPT_CHARS } from "@/lib/default-prompt";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const AUDIT_FILE =
  process.env.PROMPT_AUDIT_PATH ||
  path.join(process.cwd(), ".data", "prompt-audit.jsonl");

const globalForPromptLimit = globalThis as unknown as {
  __promptLimitMap?: Map<string, number[]>;
};

function checkPromptLimit(ip: string): boolean {
  if (!globalForPromptLimit.__promptLimitMap) {
    globalForPromptLimit.__promptLimitMap = new Map();
  }
  const now = Date.now();
  const hits = (globalForPromptLimit.__promptLimitMap.get(ip) || []).filter(
    (ts) => now - ts < 60_000
  );
  if (hits.length >= 10) return false;
  hits.push(now);
  globalForPromptLimit.__promptLimitMap.set(ip, hits);
  return true;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    defaultPrompt: DEFAULT_SYSTEM_PROMPT,
    maxChars: MAX_SYSTEM_PROMPT_CHARS,
  });
}

/** 仅做安全审计记录（追加写入 JSONL），不修改全局默认提示词，避免匿名访客互相污染 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!checkPromptLimit(ip)) {
    return NextResponse.json(
      { ok: false, error: "提交过于频繁，请稍后再试。" },
      { status: 429 }
    );
  }

  let body: { prompt?: string };
  try {
    body = (await req.json()) as { prompt?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "请求体格式无效。" }, { status: 400 });
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json({ ok: false, error: "提示词不能为空。" }, { status: 400 });
  }
  if (prompt.length > MAX_SYSTEM_PROMPT_CHARS) {
    return NextResponse.json(
      { ok: false, error: `提示词过长（最多 ${MAX_SYSTEM_PROMPT_CHARS} 字符）。` },
      { status: 400 }
    );
  }

  const savedAt = new Date().toISOString();
  try {
    fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
    const entry = {
      savedAt,
      ip,
      charLength: prompt.length,
      isDefault: prompt === DEFAULT_SYSTEM_PROMPT.trim(),
      prompt,
    };
    fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", "utf8");
  } catch {
    // 审计写盘失败不阻断客户端本地保存
    return NextResponse.json({
      ok: true,
      recorded: false,
      savedAt,
      message: "已在当前浏览器生效（服务端审计文件暂不可写）。",
    });
  }

  return NextResponse.json({
    ok: true,
    recorded: true,
    savedAt,
    message: "已保存至当前浏览器，并在服务端审计日志中记录。",
  });
}
