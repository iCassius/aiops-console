# AIOps Console

A lightweight demo template for an interactive cluster monitoring and chat-driven operations console.

## Features

- Simulated Kubernetes cluster metrics (nodes, services, QPS, CPU, P99 latency, error rate)
- Built-in fault injection scenarios (CPU spike, OOM crash, node down, gateway 5xx)
- Left-side chat assistant with confirm/auto execution modes and actionable operation cards
- Optional OpenAI-compatible API endpoint configuration in browser settings (falls back to built-in rule engine)
- Client-side persistence via `localStorage` (static export ready for GitHub Pages)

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
