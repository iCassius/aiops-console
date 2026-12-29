import fs from "node:fs";
import path from "node:path";

const ACTIVITY_FILE =
  process.env.ACTIVITY_AUDIT_PATH ||
  path.join(process.cwd(), ".data", "activity-audit.jsonl");

/** 纯服务端追加写入访问/操作审计日志（失败静默，不阻断业务请求） */
export function appendServerAudit(
  event: string,
  meta: Record<string, unknown>
): void {
  try {
    fs.mkdirSync(path.dirname(ACTIVITY_FILE), { recursive: true });
    const entry = {
      ts: new Date().toISOString(),
      event,
      ...meta,
    };
    fs.appendFileSync(ACTIVITY_FILE, JSON.stringify(entry) + "\n", "utf8");
  } catch {
    // ignore disk errors
  }
}
