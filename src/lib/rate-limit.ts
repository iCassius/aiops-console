/** 服务端限流、并发锁与每日配额守卫（保护本地 Strata 推理节点与 VM 带宽） */

interface RateState {
  ipBuckets: Map<string, number[]>;
  activeCount: number;
  dailyDate: string;
  dailyUsed: number;
}

const globalForRate = globalThis as unknown as { __cassiusRateState?: RateState };

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getState(): RateState {
  if (!globalForRate.__cassiusRateState) {
    globalForRate.__cassiusRateState = {
      ipBuckets: new Map(),
      activeCount: 0,
      dailyDate: getTodayKey(),
      dailyUsed: 0,
    };
  }
  const st = globalForRate.__cassiusRateState;
  const today = getTodayKey();
  if (st.dailyDate !== today) {
    st.dailyDate = today;
    st.dailyUsed = 0;
  }
  return st;
}

export function getRateConfig() {
  return {
    perMin: Number(process.env.RATE_LIMIT_PER_MIN || 8),
    dailyLimit: Number(process.env.DAILY_LIMIT || 120),
    maxConcurrency: Number(process.env.MAX_CONCURRENCY || 1),
    maxPromptChars: Number(process.env.MAX_PROMPT_CHARS || 4000),
  };
}

export function getClientIp(headers: Headers): string {
  const candidates = [
    headers.get("eo-connecting-ip"),
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const c of candidates) {
    if (c && c.trim()) return c.trim();
  }
  return "unknown";
}

export type AcquireResult =
  | { ok: true; remainingToday: number; release: () => void }
  | { ok: false; status: number; message: string; retryAfterSec?: number };

export function tryAcquireGenerationSlot(ip: string): AcquireResult {
  const st = getState();
  const cfg = getRateConfig();
  const now = Date.now();
  const windowMs = 60 * 1000;

  if (st.dailyUsed >= cfg.dailyLimit) {
    return {
      ok: false,
      status: 429,
      message: `今日全局生成额度已达上限（${cfg.dailyLimit} 次），请明日再试。`,
    };
  }

  if (st.activeCount >= cfg.maxConcurrency) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: 10,
      message: `当前有 ${st.activeCount} 个生成任务正在运行，本地模型并发上限为 ${cfg.maxConcurrency}，请稍候几秒再试。`,
    };
  }

  const hits = (st.ipBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= cfg.perMin) {
    const oldest = hits[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return {
      ok: false,
      status: 429,
      retryAfterSec,
      message: `请求过于频繁（单 IP 限制 ${cfg.perMin} 次/分钟），请在 ${retryAfterSec} 秒后重试。`,
    };
  }

  hits.push(now);
  st.ipBuckets.set(ip, hits);
  st.activeCount += 1;
  st.dailyUsed += 1;

  let released = false;
  return {
    ok: true,
    remainingToday: Math.max(0, cfg.dailyLimit - st.dailyUsed),
    release: () => {
      if (released) return;
      released = true;
      st.activeCount = Math.max(0, st.activeCount - 1);
    },
  };
}

export function getRateSnapshot() {
  const st = getState();
  const cfg = getRateConfig();
  return {
    activeGenerations: st.activeCount,
    maxConcurrency: cfg.maxConcurrency,
    dailyUsed: st.dailyUsed,
    dailyLimit: cfg.dailyLimit,
    perMinLimit: cfg.perMin,
  };
}
