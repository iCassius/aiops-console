# AIOps Studio

A full-stack workspace combining live AI-powered React app generation with a simulated cluster operations console.

## What Is Real vs Simulated

| Module | Status | Notes |
| :--- | :--- | :--- |
| **Blank project → Live code generation** | **Real** | Server-side `/api/generate` proxies requests to an OpenAI-compatible inference backend using `<file path="...">` XML multi-file output. No template fallback substitution. |
| **React preview & runtime compilation** | **Real** | Compiles generated multi-file JSX/CSS/JS inside a sandboxed `iframe` using self-hosted React 18 UMD + Babel Standalone (`/vendor/`). |
| **Multi-turn iteration & version restore** | **Real** | Sends current generated source files back to the model for iterative updates; snapshots are versioned and restorable. |
| **Rate limit, concurrency lock & health check** | **Real** | `/api/health` and `/api/generate` enforce per-IP rate limits, daily quota, single/bounded concurrency, prompt length caps, and timeouts. |
| **AIOps cluster console (`模拟`)** | **Simulated** | Nodes, deployments, chaos injection, alerts, rollback/scale actions, and audit logs run in-browser as a demo workflow (with strict target validation). |
| **Pre-populated sample apps (`示例`)** | **Sample** | Pre-seeded projects showcase version history and workspace UX. |
| **Workspace persistence** | **Browser local** | Projects, threads, and snapshots are stored in `localStorage`. |

## Quick Start

```bash
npm install
cp .env.example .env.local
# Configure LLM_BASE_URL and LLM_MODEL in .env.local
npm run dev
```

Open `http://localhost:3102`.

## Production Build (Standalone)

```bash
npm run typecheck
npm run build
PORT=3102 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

## License

MIT
