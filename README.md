# AIOps Studio

A lightweight demo template combining an interactive app builder workspace and a simulated cluster operations console.

## Features

### App Builder Workspace
- Pre-populated sample projects with multi-turn iteration history (2048 game, Task Manager, Pomodoro Timer, Markdown Notes)
- Create new apps from natural language prompts or quick templates
- Live sandboxed `iframe` preview with desktop/mobile viewport toggle
- Multi-file code viewer (`index.html`, `styles.css`, `app.js`) with one-click copy
- Version snapshot history with one-click restore (persisted in `localStorage`)

### Cluster Operations Console
- Simulated cluster metrics (nodes, deployments, QPS, CPU, P99 latency, error rate)
- Built-in fault injection scenarios (CPU spike, OOM crash, node down, gateway 5xx)
- Left-side chat assistant with confirm/auto execution modes and strict target validation (blocks unknown service/node names instead of falling back to other targets)
- Optional OpenAI-compatible API endpoint configuration in browser settings (falls back to built-in rule engine)

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3102`.

## Build Static Export

```bash
npm run typecheck
npm run build
```

Static output is generated in `out/`.

## Docker

```bash
docker compose up --build
```

## License

MIT
