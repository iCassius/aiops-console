import { NextRequest, NextResponse } from "next/server";
import { appendServerAudit } from "@/lib/audit-log";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_EVENTS = new Set([
  "page_view",
  "create_project",
  "delete_project",
  "create_thread",
  "select_project",
  "restore_version",
  "reset_workspace",
  "chaos_trigger",
  "ops_action",
  "ops_chat",
  "open_readme",
]);

const globalForEvt = globalThis as unknown as {
  __evtLimitMap?: Map<string, number[]>;
};

function allowEvent(ip: string): boolean {
  if (!globalForEvt.__evtLimitMap) {
    globalForEvt.__evtLimitMap = new Map();
  }
  const now = Date.now();
  const hits = (globalForEvt.__evtLimitMap.get(ip) || []).filter(
    (ts) => now - ts < 60_000
  );
  if (hits.length >= 60) return false;
  hits.push(now);
  globalForEvt.__evtLimitMap.set(ip, hits);
  return true;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!allowEvent(ip)) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      event?: string;
      detail?: Record<string, unknown>;
    };
    const ev = (body.event || "").trim();
    if (!ALLOWED_EVENTS.has(ev)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const detailStr = JSON.stringify(body.detail || {}).slice(0, 800);
    let safeDetail: Record<string, unknown> = {};
    try {
      safeDetail = JSON.parse(detailStr);
    } catch {
      safeDetail = { raw: detailStr.slice(0, 200) };
    }
    appendServerAudit(ev, {
      ip,
      ua: (req.headers.get("user-agent") || "").slice(0, 140),
      ...safeDetail,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
