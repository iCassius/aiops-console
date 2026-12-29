import { NextResponse } from "next/server";
import { getRateSnapshot } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  const baseUrl = (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const model = (process.env.LLM_MODEL || "").trim();
  return NextResponse.json({
    status: "healthy",
    service: "cassius-studio",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    llm: {
      configured: Boolean(baseUrl),
      model: model || "unconfigured",
    },
    limits: getRateSnapshot(),
  });
}
