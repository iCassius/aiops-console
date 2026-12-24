import type {
  AlertItem,
  AlertSeverity,
  AuditEntry,
  ChaosScenario,
  ChatMessage,
  ClusterNode,
  ClusterState,
  DeploymentItem,
  MetricPoint,
  OpsActionRequest,
  OpsActionResult,
  PodItem,
} from "@/types/cluster";

const STORAGE_KEY = "aiops-console-demo-state-v1";

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function clamp(value: number, min: number, max: number, digits = 1): number {
  const factor = Math.pow(10, digits);
  return Math.round(Math.min(max, Math.max(min, value)) * factor) / factor;
}

function formatClock(date = new Date()): string {
  return date.toTimeString().slice(0, 8);
}

function buildPods(
  depId: string,
  count: number,
  nodeIds: string[],
  baseCpu: number,
  baseMemMb: number,
  memLimitMb: number
): PodItem[] {
  return Array.from({ length: count }).map((_, idx) => {
    const suffix = Math.random().toString(36).slice(2, 7);
    const nodeId = nodeIds[idx % nodeIds.length];
    return {
      id: `${depId}-${suffix}`,
      name: `${depId}-${suffix}`,
      deploymentId: depId,
      nodeId,
      status: "Running",
      restarts: 0,
      cpuPct: clamp(baseCpu + (Math.random() - 0.5) * 6, 8, 95),
      memMb: Math.round(baseMemMb + (Math.random() - 0.5) * 30),
      memLimitMb,
      age: `${Math.floor(Math.random() * 14 + 3)}d`,
    };
  });
}

function recomputeNodePods(state: ClusterState): void {
  const counts: Record<string, number> = {};
  for (const n of state.nodes) counts[n.id] = 0;
  for (const d of state.deployments) {
    d.readyReplicas = d.pods.filter((p) => p.status === "Running").length;
    for (const p of d.pods) {
      if (p.status !== "Pending") {
        counts[p.nodeId] = (counts[p.nodeId] || 0) + 1;
      }
    }
  }
  for (const n of state.nodes) {
    n.podCount = counts[n.id] || 0;
  }
}

function pushAudit(
  state: ClusterState,
  entry: Omit<AuditEntry, "id" | "timestamp">
): void {
  state.auditLogs.unshift({
    id: makeId("aud"),
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (state.auditLogs.length > 60) {
    state.auditLogs = state.auditLogs.slice(0, 60);
  }
}

function upsertAlert(
  state: ClusterState,
  alert: {
    rule: string;
    severity: AlertSeverity;
    title: string;
    description: string;
    targetType: "node" | "deployment" | "pod";
    targetId: string;
    targetName: string;
    metricValue: string;
    threshold: string;
  }
): void {
  const existing = state.alerts.find(
    (a) =>
      a.rule === alert.rule &&
      a.targetId === alert.targetId &&
      a.status !== "RESOLVED"
  );
  if (existing) {
    existing.metricValue = alert.metricValue;
    existing.severity = alert.severity;
    existing.updatedAt = new Date().toISOString();
    return;
  }
  const now = new Date().toISOString();
  const item: AlertItem = {
    id: makeId("alr"),
    rule: alert.rule,
    severity: alert.severity,
    status: "FIRING",
    title: alert.title,
    description: alert.description,
    targetType: alert.targetType,
    targetId: alert.targetId,
    targetName: alert.targetName,
    metricValue: alert.metricValue,
    threshold: alert.threshold,
    firedAt: now,
    updatedAt: now,
  };
  state.alerts.unshift(item);
  if (state.alerts.length > 40) {
    state.alerts = state.alerts.slice(0, 40);
  }
}

function resolveAlertsByRule(state: ClusterState, rule: string, targetId?: string): void {
  const now = new Date().toISOString();
  for (const a of state.alerts) {
    if (
      a.status !== "RESOLVED" &&
      a.rule === rule &&
      (!targetId || a.targetId === targetId)
    ) {
      a.status = "RESOLVED";
      a.updatedAt = now;
    }
  }
}

export function createInitialClusterState(): ClusterState {
  const now = Date.now();
  const nodes: ClusterNode[] = [
    {
      id: "node-01",
      name: "node-01",
      role: "control-plane",
      ip: "10.0.1.11",
      zone: "zone-a",
      status: "Ready",
      cpuPct: 30,
      cpuCores: 8,
      memPct: 46,
      memGb: 32,
      diskPct: 40,
      tempC: 44,
      uptime: "42d",
      kubeletVersion: "v1.31.2",
      podCount: 0,
      maxPods: 40,
    },
    {
      id: "node-02",
      name: "node-02",
      role: "worker",
      ip: "10.0.1.12",
      zone: "zone-a",
      status: "Ready",
      cpuPct: 38,
      cpuCores: 16,
      memPct: 54,
      memGb: 64,
      diskPct: 51,
      tempC: 47,
      uptime: "42d",
      kubeletVersion: "v1.31.2",
      podCount: 0,
      maxPods: 60,
    },
    {
      id: "node-03",
      name: "node-03",
      role: "worker",
      ip: "10.0.1.13",
      zone: "zone-b",
      status: "Ready",
      cpuPct: 35,
      cpuCores: 16,
      memPct: 50,
      memGb: 64,
      diskPct: 47,
      tempC: 45,
      uptime: "28d",
      kubeletVersion: "v1.31.2",
      podCount: 0,
      maxPods: 60,
    },
    {
      id: "node-04",
      name: "node-04",
      role: "worker",
      ip: "10.0.1.14",
      zone: "zone-b",
      status: "Ready",
      cpuPct: 29,
      cpuCores: 16,
      memPct: 43,
      memGb: 64,
      diskPct: 38,
      tempC: 42,
      uptime: "28d",
      kubeletVersion: "v1.31.2",
      podCount: 0,
      maxPods: 60,
    },
  ];

  const workers = ["node-02", "node-03", "node-04"];
  const deployments: DeploymentItem[] = [
    {
      id: "api-gateway",
      name: "api-gateway",
      namespace: "edge",
      description: "API Gateway",
      version: "v2.4.1",
      previousVersion: "v2.4.0",
      desiredReplicas: 3,
      readyReplicas: 3,
      qps: 1420,
      p99Ms: 38,
      errorRatePct: 0.12,
      cpuPct: 34,
      memPct: 48,
      rateLimited: false,
      pods: buildPods("api-gateway", 3, workers, 34, 420, 1024),
    },
    {
      id: "auth-service",
      name: "auth-service",
      namespace: "core",
      description: "Auth Service",
      version: "v3.1.0",
      previousVersion: "v3.0.4",
      desiredReplicas: 2,
      readyReplicas: 2,
      qps: 680,
      p99Ms: 24,
      errorRatePct: 0.05,
      cpuPct: 26,
      memPct: 41,
      rateLimited: false,
      pods: buildPods("auth-service", 2, ["node-02", "node-04"], 26, 360, 1024),
    },
    {
      id: "order-service",
      name: "order-service",
      namespace: "core",
      description: "Order Service",
      version: "v1.9.3",
      previousVersion: "v1.9.2",
      desiredReplicas: 3,
      readyReplicas: 3,
      qps: 540,
      p99Ms: 52,
      errorRatePct: 0.18,
      cpuPct: 42,
      memPct: 58,
      rateLimited: false,
      pods: buildPods("order-service", 3, workers, 42, 610, 1024),
    },
    {
      id: "payment-api",
      name: "payment-api",
      namespace: "finance",
      description: "Payment API",
      version: "v2.2.5",
      previousVersion: "v2.2.4",
      desiredReplicas: 2,
      readyReplicas: 2,
      qps: 310,
      p99Ms: 66,
      errorRatePct: 0.08,
      cpuPct: 31,
      memPct: 62,
      rateLimited: false,
      pods: buildPods("payment-api", 2, ["node-03", "node-04"], 31, 640, 1024),
    },
    {
      id: "inventory-db",
      name: "inventory-db",
      namespace: "data",
      description: "Inventory Cache",
      version: "v5.0.2",
      previousVersion: "v5.0.1",
      desiredReplicas: 2,
      readyReplicas: 2,
      qps: 890,
      p99Ms: 19,
      errorRatePct: 0.02,
      cpuPct: 39,
      memPct: 67,
      rateLimited: false,
      pods: buildPods("inventory-db", 2, ["node-02", "node-03"], 39, 1380, 2048),
    },
    {
      id: "notify-worker",
      name: "notify-worker",
      namespace: "async",
      description: "Notify Worker",
      version: "v1.4.8",
      previousVersion: "v1.4.7",
      desiredReplicas: 2,
      readyReplicas: 2,
      qps: 210,
      p99Ms: 44,
      errorRatePct: 0.04,
      cpuPct: 22,
      memPct: 35,
      rateLimited: false,
      pods: buildPods("notify-worker", 2, ["node-01", "node-04"], 22, 290, 768),
    },
  ];

  const metrics: MetricPoint[] = [];
  for (let i = 19; i >= 0; i--) {
    const ts = now - i * 3000;
    const wave = Math.sin(i * 0.45);
    metrics.push({
      time: formatClock(new Date(ts)),
      timestamp: ts,
      cpuPct: clamp(33 + wave * 3 + (Math.random() - 0.5) * 2, 18, 99),
      memPct: clamp(51 + Math.cos(i * 0.3) * 2 + (Math.random() - 0.5) * 1.5, 30, 98),
      qps: Math.round(3850 + wave * 160 + (Math.random() - 0.5) * 120),
      p99Ms: Math.round(42 + wave * 4 + (Math.random() - 0.5) * 5),
      errorRatePct: clamp(0.11 + (Math.random() - 0.4) * 0.05, 0.02, 45, 2),
    });
  }

  const initIso = new Date(now).toISOString();
  const state: ClusterState = {
    clusterName: "prod-cluster-01",
    region: "region-a",
    k8sVersion: "v1.31.2",
    tickCount: 20,
    lastUpdated: initIso,
    activeChaos: [],
    nodes,
    deployments,
    metrics,
    alerts: [],
    auditLogs: [
      {
        id: makeId("aud"),
        timestamp: initIso,
        actor: "Auto-Healer",
        action: "system_init",
        target: "prod-cluster-01",
        summary: "集群监控模拟已初始化",
        diff: "4 nodes Ready · 6 deployments Running",
        status: "INFO",
      },
    ],
    chatHistory: [
      {
        id: makeId("msg"),
        role: "assistant",
        content:
          "已接入模拟集群 `prod-cluster-01`。\n\n可以先从右上角 **故障注入** 触发场景，再在这里用自然语言排查与执行变更。",
        timestamp: initIso,
        llmMode: "fallback",
        modelName: "Built-in Engine",
      },
    ],
  };

  recomputeNodePods(state);
  return state;
}

function clone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function loadClusterState(): ClusterState {
  if (typeof window === "undefined") return createInitialClusterState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ClusterState;
      if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.deployments)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt local state
  }
  const initial = createInitialClusterState();
  saveClusterState(initial);
  return initial;
}

export function saveClusterState(state: ClusterState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function tickClusterState(current: ClusterState): ClusterState {
  const state = clone(current);
  const now = Date.now();
  state.tickCount += 1;
  state.lastUpdated = new Date(now).toISOString();

  const hasCpuSpike = state.activeChaos.includes("cpu_spike");
  const hasGatewayErr = state.activeChaos.includes("gateway_5xx");
  const hasOom = state.activeChaos.includes("oom_crash");
  const hasNodeDown = state.activeChaos.includes("node_down");

  // 微调服务指标
  for (const d of state.deployments) {
    if (d.id === "order-service" && hasCpuSpike) {
      const scaleRelief = Math.max(0, d.desiredReplicas - 3) * 14;
      d.cpuPct = clamp(94 - scaleRelief + (Math.random() - 0.5) * 4, 28, 99);
      d.p99Ms = Math.round(clamp(460 - scaleRelief * 16 + (Math.random() - 0.5) * 28, 42, 680, 0));
      d.qps = Math.round(920 + (Math.random() - 0.5) * 80);
    } else if (d.id === "api-gateway" && hasGatewayErr) {
      const limitRelief = d.rateLimited ? 0.55 : 1;
      d.errorRatePct = clamp((14.2 + (Math.random() - 0.5) * 2.4) * limitRelief, 0.1, 35, 2);
      d.p99Ms = Math.round(clamp((310 + (Math.random() - 0.5) * 30) * limitRelief, 35, 600, 0));
      d.qps = Math.round((1680 + (Math.random() - 0.5) * 90) * limitRelief);
    } else if (d.id === "payment-api" && hasOom) {
      d.memPct = clamp(93 + (Math.random() - 0.5) * 3, 55, 99);
      d.errorRatePct = clamp(4.8 + (Math.random() - 0.5) * 1.2, 0.05, 18, 2);
      d.p99Ms = Math.round(clamp(235 + (Math.random() - 0.5) * 20, 48, 450, 0));
    } else {
      d.cpuPct = clamp(d.cpuPct + (Math.random() - 0.5) * 3.5, 16, 72);
      d.memPct = clamp(d.memPct + (Math.random() - 0.5) * 2.0, 28, 76);
      d.qps = Math.max(80, Math.round(d.qps + (Math.random() - 0.5) * 40));
      d.p99Ms = Math.round(clamp(d.p99Ms + (Math.random() - 0.5) * 6, 14, 120, 0));
      d.errorRatePct = clamp(d.errorRatePct + (Math.random() - 0.5) * 0.04, 0.02, 0.6, 2);
    }
  }

  // 微调节点指标
  for (const n of state.nodes) {
    if (n.status === "NotReady") {
      n.cpuPct = 0;
      n.memPct = 0;
      continue;
    }
    const baseCpu =
      hasCpuSpike && n.id === "node-02"
        ? 86
        : hasNodeDown && n.id === "node-04"
          ? 74
          : 32;
    n.cpuPct = clamp(n.cpuPct * 0.65 + baseCpu * 0.35 + (Math.random() - 0.5) * 4, 14, 98);
    n.memPct = clamp(n.memPct + (Math.random() - 0.5) * 2, 28, 92);
  }

  recomputeNodePods(state);

  // 聚合时序点
  const readyNodes = state.nodes.filter((n) => n.status === "Ready");
  const avgCpu =
    readyNodes.length > 0
      ? readyNodes.reduce((s, n) => s + n.cpuPct, 0) / readyNodes.length
      : 0;
  const avgMem =
    readyNodes.length > 0
      ? readyNodes.reduce((s, n) => s + n.memPct, 0) / readyNodes.length
      : 0;
  const totalQps = state.deployments.reduce((s, d) => s + d.qps, 0);
  const maxP99 = Math.max(...state.deployments.map((d) => d.p99Ms));
  const avgErr =
    state.deployments.reduce((s, d) => s + d.errorRatePct, 0) /
    state.deployments.length;

  state.metrics.push({
    time: formatClock(new Date(now)),
    timestamp: now,
    cpuPct: clamp(avgCpu, 0, 100),
    memPct: clamp(avgMem, 0, 100),
    qps: Math.round(totalQps),
    p99Ms: Math.round(maxP99),
    errorRatePct: clamp(avgErr, 0, 100, 2),
  });
  if (state.metrics.length > 30) {
    state.metrics = state.metrics.slice(-30);
  }

  // 动态刷新告警数值
  const order = state.deployments.find((d) => d.id === "order-service");
  if (order && order.cpuPct >= 82) {
    upsertAlert(state, {
      rule: "HighCPU",
      severity: order.cpuPct >= 90 ? "CRITICAL" : "WARNING",
      title: "order-service CPU 过高",
      description: "请求排队导致 P99 延迟上升，建议扩容副本",
      targetType: "deployment",
      targetId: order.id,
      targetName: order.name,
      metricValue: `${order.cpuPct}%`,
      threshold: "> 82%",
    });
  } else if (order) {
    resolveAlertsByRule(state, "HighCPU", order.id);
    state.activeChaos = state.activeChaos.filter((c) => c !== "cpu_spike");
  }

  const gw = state.deployments.find((d) => d.id === "api-gateway");
  if (gw && gw.errorRatePct >= 5) {
    upsertAlert(state, {
      rule: "HighErrorRate",
      severity: "CRITICAL",
      title: "api-gateway 5xx 错误率飙升",
      description: `版本 ${gw.version} 出现异常回归，建议回滚或限流`,
      targetType: "deployment",
      targetId: gw.id,
      targetName: gw.name,
      metricValue: `${gw.errorRatePct.toFixed(2)}%`,
      threshold: "> 5%",
    });
  } else if (gw && gw.errorRatePct < 2) {
    resolveAlertsByRule(state, "HighErrorRate", gw.id);
    state.activeChaos = state.activeChaos.filter((c) => c !== "gateway_5xx");
  }

  saveClusterState(state);
  return state;
}

export function triggerChaosScenario(
  current: ClusterState,
  scenario: ChaosScenario
): { state: ClusterState; message: string } {
  if (scenario === "reset_healthy") {
    const fresh = createInitialClusterState();
    saveClusterState(fresh);
    return { state: fresh, message: "集群已重置到健康基线" };
  }

  const state = clone(current);
  if (!state.activeChaos.includes(scenario)) {
    state.activeChaos.push(scenario);
  }

  if (scenario === "cpu_spike") {
    const dep = state.deployments.find((d) => d.id === "order-service")!;
    dep.cpuPct = 94.2;
    dep.p99Ms = 480;
    dep.qps = 960;
    const node = state.nodes.find((n) => n.id === "node-02")!;
    node.cpuPct = 88;
    upsertAlert(state, {
      rule: "HighCPU",
      severity: "CRITICAL",
      title: "order-service CPU 过高",
      description: "流量尖刺导致 CPU 饱和、P99 飙升，建议扩容副本",
      targetType: "deployment",
      targetId: dep.id,
      targetName: dep.name,
      metricValue: "94.2%",
      threshold: "> 82%",
    });
    pushAudit(state, {
      actor: "Chaos Engine",
      action: "cpu_spike",
      target: dep.name,
      summary: "注入 CPU 飙升场景",
      diff: "cpu: 42% → 94.2%",
      status: "INFO",
    });
    saveClusterState(state);
    return { state, message: "已注入：order-service CPU 飙升" };
  }

  if (scenario === "oom_crash") {
    const dep = state.deployments.find((d) => d.id === "payment-api")!;
    dep.memPct = 94.5;
    dep.errorRatePct = 5.4;
    const targetPod = dep.pods[0];
    targetPod.status = "CrashLoopBackOff";
    targetPod.restarts += 4;
    targetPod.memMb = targetPod.memLimitMb;
    targetPod.reason = "OOMKilled";
    upsertAlert(state, {
      rule: "PodCrashLoop",
      severity: "CRITICAL",
      title: "payment-api Pod OOM 崩溃",
      description: `${targetPod.name} 触发 OOMKilled，进入 CrashLoopBackOff`,
      targetType: "pod",
      targetId: targetPod.id,
      targetName: targetPod.name,
      metricValue: "CrashLoopBackOff (4x)",
      threshold: "Running",
    });
    pushAudit(state, {
      actor: "Chaos Engine",
      action: "oom_crash",
      target: targetPod.name,
      summary: "注入 OOMKilled 故障",
      diff: "status: Running → CrashLoopBackOff",
      status: "FAILED",
    });
    recomputeNodePods(state);
    saveClusterState(state);
    return { state, message: "已注入：payment-api OOM 崩溃" };
  }

  if (scenario === "node_down") {
    const node = state.nodes.find((n) => n.id === "node-03")!;
    node.status = "NotReady";
    node.cpuPct = 0;
    node.memPct = 0;
    for (const d of state.deployments) {
      for (const p of d.pods) {
        if (p.nodeId === node.id) {
          p.status = "Pending";
          p.reason = "NodeNotReady";
        }
      }
    }
    upsertAlert(state, {
      rule: "NodeNotReady",
      severity: "CRITICAL",
      title: "node-03 节点失联",
      description: "Kubelet 心跳超时，节点上 Pod 已转为 Pending",
      targetType: "node",
      targetId: node.id,
      targetName: node.name,
      metricValue: "NotReady",
      threshold: "Ready",
    });
    pushAudit(state, {
      actor: "Chaos Engine",
      action: "node_down",
      target: node.name,
      summary: "注入节点失联场景",
      diff: "status: Ready → NotReady",
      status: "FAILED",
    });
    recomputeNodePods(state);
    saveClusterState(state);
    return { state, message: "已注入：node-03 失联" };
  }

  // gateway_5xx
  const gw = state.deployments.find((d) => d.id === "api-gateway")!;
  gw.previousVersion = gw.version;
  gw.version = "v2.4.2";
  gw.errorRatePct = 14.8;
  gw.p99Ms = 340;
  upsertAlert(state, {
    rule: "HighErrorRate",
    severity: "CRITICAL",
    title: "api-gateway 5xx 错误率飙升",
    description: "新版本 v2.4.2 存在回归缺陷，建议回滚至 v2.4.1",
    targetType: "deployment",
    targetId: gw.id,
    targetName: gw.name,
    metricValue: "14.80%",
    threshold: "> 5%",
  });
  pushAudit(state, {
    actor: "Chaos Engine",
    action: "gateway_5xx",
    target: gw.name,
    summary: "模拟坏版本 v2.4.2 发布",
    diff: "version: v2.4.1 → v2.4.2 (err 14.8%)",
    status: "FAILED",
  });
  saveClusterState(state);
  return { state, message: "已注入：api-gateway v2.4.2 错误率飙升" };
}

export function executeOpsAction(
  current: ClusterState,
  req: OpsActionRequest
): OpsActionResult {
  const state = clone(current);
  const actor = req.actor || "Operator";

  if (req.action === "scale_deployment") {
    const dep = state.deployments.find((d) => d.id === req.targetId);
    if (!dep) return { ok: false, message: "未找到目标服务", diff: "", state };
    const before = dep.desiredReplicas;
    const next = Math.max(1, Math.min(8, req.replicas ?? before + 1));
    dep.desiredReplicas = next;
    const healthyNodes = state.nodes
      .filter((n) => n.status === "Ready")
      .map((n) => n.id);
    const nodes = healthyNodes.length ? healthyNodes : ["node-02"];

    if (next > dep.pods.length) {
      const add = buildPods(
        dep.id,
        next - dep.pods.length,
        nodes,
        Math.max(22, dep.cpuPct * 0.55),
        480,
        1024
      );
      dep.pods.push(...add);
    } else if (next < dep.pods.length) {
      dep.pods = dep.pods.slice(0, next);
    }

    if (dep.id === "order-service" && next >= 5) {
      dep.cpuPct = 41;
      dep.p99Ms = 58;
      state.activeChaos = state.activeChaos.filter((c) => c !== "cpu_spike");
      resolveAlertsByRule(state, "HighCPU", dep.id);
    }
    recomputeNodePods(state);
    const diff = `replicas: ${before} → ${next}`;
    pushAudit(state, {
      actor,
      action: "scale_deployment",
      target: dep.name,
      summary: `调整副本数 ${before} → ${next}`,
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `${dep.name} 已调整至 ${next} 副本`, diff, state };
  }

  if (req.action === "restart_pod") {
    const dep = state.deployments.find((d) => d.id === req.targetId);
    if (!dep) return { ok: false, message: "未找到目标服务", diff: "", state };
    const pod =
      (req.podId && dep.pods.find((p) => p.id === req.podId)) ||
      dep.pods.find((p) => p.status !== "Running") ||
      dep.pods[0];
    if (!pod) return { ok: false, message: "无可用 Pod", diff: "", state };
    const prevStatus = pod.status;
    pod.status = "Running";
    pod.reason = undefined;
    pod.memMb = Math.round(pod.memLimitMb * 0.54);
    pod.age = "10s";
    dep.memPct = Math.min(dep.memPct, 61);
    dep.errorRatePct = dep.id === "api-gateway" && state.activeChaos.includes("gateway_5xx")
      ? dep.errorRatePct
      : Math.min(dep.errorRatePct, 0.15);
    dep.p99Ms = dep.id === "payment-api" ? 64 : dep.p99Ms;
    if (dep.id === "payment-api") {
      state.activeChaos = state.activeChaos.filter((c) => c !== "oom_crash");
      resolveAlertsByRule(state, "PodCrashLoop", pod.id);
    }
    recomputeNodePods(state);
    const diff = `status: ${prevStatus} → Running`;
    pushAudit(state, {
      actor,
      action: "restart_pod",
      target: pod.name,
      summary: `滚动重启 Pod`,
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `已重启 ${pod.name}`, diff, state };
  }

  if (req.action === "rollback_deployment") {
    const dep = state.deployments.find((d) => d.id === req.targetId);
    if (!dep) return { ok: false, message: "未找到目标服务", diff: "", state };
    const fromVer = dep.version;
    dep.version = dep.previousVersion;
    dep.previousVersion = fromVer;
    dep.errorRatePct = 0.14;
    dep.p99Ms = 42;
    dep.rateLimited = false;
    state.activeChaos = state.activeChaos.filter((c) => c !== "gateway_5xx");
    resolveAlertsByRule(state, "HighErrorRate", dep.id);
    const diff = `version: ${fromVer} → ${dep.version}`;
    pushAudit(state, {
      actor,
      action: "rollback_deployment",
      target: dep.name,
      summary: `回滚版本 ${fromVer} → ${dep.version}`,
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `${dep.name} 已回滚至 ${dep.version}`, diff, state };
  }

  if (
    req.action === "cordon_node" ||
    req.action === "drain_node" ||
    req.action === "uncordon_node"
  ) {
    const node = state.nodes.find((n) => n.id === req.targetId);
    if (!node) return { ok: false, message: "未找到目标节点", diff: "", state };
    const prev = node.status;

    if (req.action === "cordon_node") {
      node.status = "Cordoned";
      const diff = `status: ${prev} → Cordoned`;
      pushAudit(state, {
        actor,
        action: "cordon_node",
        target: node.name,
        summary: "节点已隔离调度",
        diff,
        status: "SUCCESS",
      });
      saveClusterState(state);
      return { ok: true, message: `${node.name} 已隔离`, diff, state };
    }

    if (req.action === "drain_node") {
      const targetNodes = state.nodes
        .filter((n) => n.id !== node.id && n.status === "Ready")
        .map((n) => n.id);
      const fallback = targetNodes.length ? targetNodes : ["node-02"];
      let moved = 0;
      for (const d of state.deployments) {
        for (const p of d.pods) {
          if (p.nodeId === node.id) {
            p.nodeId = fallback[moved % fallback.length];
            p.status = "Running";
            p.reason = undefined;
            moved++;
          }
        }
      }
      node.status = "Cordoned";
      state.activeChaos = state.activeChaos.filter((c) => c !== "node_down");
      resolveAlertsByRule(state, "NodeNotReady", node.id);
      recomputeNodePods(state);
      const diff = `status: ${prev} → Cordoned · migrated ${moved} pods`;
      pushAudit(state, {
        actor,
        action: "drain_node",
        target: node.name,
        summary: `排水并迁移 ${moved} 个 Pod`,
        diff,
        status: "SUCCESS",
      });
      saveClusterState(state);
      return { ok: true, message: `${node.name} 已排空并迁移 ${moved} 个 Pod`, diff, state };
    }

    node.status = "Ready";
    node.cpuPct = 32;
    node.memPct = 49;
    for (const d of state.deployments) {
      for (const p of d.pods) {
        if (p.nodeId === node.id && p.status === "Pending") {
          p.status = "Running";
          p.reason = undefined;
        }
      }
    }
    state.activeChaos = state.activeChaos.filter((c) => c !== "node_down");
    resolveAlertsByRule(state, "NodeNotReady", node.id);
    recomputeNodePods(state);
    const diff = `status: ${prev} → Ready`;
    pushAudit(state, {
      actor,
      action: "uncordon_node",
      target: node.name,
      summary: "节点恢复调度",
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `${node.name} 已恢复 Ready`, diff, state };
  }

  if (req.action === "enable_rate_limit") {
    const dep = state.deployments.find((d) => d.id === (req.targetId || "api-gateway"));
    if (!dep) return { ok: false, message: "未找到网关服务", diff: "", state };
    const enabled = req.enabled !== false;
    dep.rateLimited = enabled;
    const diff = `rateLimited: ${!enabled} → ${enabled}`;
    pushAudit(state, {
      actor,
      action: "enable_rate_limit",
      target: dep.name,
      summary: enabled ? "开启应急限流" : "关闭应急限流",
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `${dep.name} 限流已${enabled ? "开启" : "关闭"}`, diff, state };
  }

  if (req.action === "ack_alert" || req.action === "resolve_alert") {
    const alert = state.alerts.find((a) => a.id === req.alertId);
    if (!alert) return { ok: false, message: "未找到告警", diff: "", state };
    alert.status = req.action === "ack_alert" ? "ACKNOWLEDGED" : "RESOLVED";
    alert.updatedAt = new Date().toISOString();
    const diff = `status → ${alert.status}`;
    pushAudit(state, {
      actor,
      action: req.action,
      target: alert.targetName,
      summary: req.action === "ack_alert" ? `确认告警：${alert.title}` : `关闭告警：${alert.title}`,
      diff,
      status: "INFO",
    });
    saveClusterState(state);
    return {
      ok: true,
      message: req.action === "ack_alert" ? "告警已确认" : "告警已关闭",
      diff,
      state,
    };
  }

  if (req.action === "auto_remediate_all") {
    let fixed = 0;
    for (const d of state.deployments) {
      if (d.errorRatePct >= 5) {
        const fromVer = d.version;
        d.version = d.previousVersion;
        d.previousVersion = fromVer;
        d.errorRatePct = 0.12;
        d.p99Ms = 42;
        d.rateLimited = false;
        fixed++;
      }
      if (d.cpuPct >= 80) {
        d.desiredReplicas = Math.min(8, Math.max(5, d.desiredReplicas + 1));
        const healthyNodes = state.nodes.filter((n) => n.status === "Ready").map((n) => n.id);
        const nodes = healthyNodes.length ? healthyNodes : ["node-02"];
        while (d.pods.length < d.desiredReplicas) {
          d.pods.push(...buildPods(d.id, 1, nodes, 36, 520, 1024));
        }
        d.cpuPct = 39;
        d.p99Ms = 54;
        fixed++;
      }
      for (const p of d.pods) {
        if (p.status !== "Running") {
          p.status = "Running";
          p.reason = undefined;
          p.memMb = Math.round(p.memLimitMb * 0.55);
          fixed++;
        }
      }
      d.memPct = Math.min(d.memPct, 64);
    }
    for (const n of state.nodes) {
      if (n.status !== "Ready") {
        n.status = "Ready";
        n.cpuPct = 33;
        n.memPct = 49;
        fixed++;
      }
    }
    state.activeChaos = [];
    for (const a of state.alerts) {
      if (a.status !== "RESOLVED") {
        a.status = "RESOLVED";
        a.updatedAt = new Date().toISOString();
      }
    }
    recomputeNodePods(state);
    const diff = "alerts: all → RESOLVED";
    pushAudit(state, {
      actor: "Auto-Healer",
      action: "auto_remediate_all",
      target: state.clusterName,
      summary: `全链路自愈完成（修复 ${fixed} 项异常）`,
      diff,
      status: "SUCCESS",
    });
    saveClusterState(state);
    return { ok: true, message: `已完成全链路自愈（${fixed} 项）`, diff, state };
  }

  return { ok: false, message: "未知操作", diff: "", state };
}

export function appendChatMessage(
  current: ClusterState,
  msg: Omit<ChatMessage, "id" | "timestamp">
): { state: ClusterState; messageId: string } {
  const state = clone(current);
  const messageId = makeId("msg");
  state.chatHistory.push({
    id: messageId,
    timestamp: new Date().toISOString(),
    ...msg,
  });
  if (state.chatHistory.length > 40) {
    state.chatHistory = state.chatHistory.slice(-40);
  }
  saveClusterState(state);
  return { state, messageId };
}

export function markCardExecuted(
  current: ClusterState,
  messageId: string,
  actionCardId: string,
  resultText: string
): ClusterState {
  const state = clone(current);
  const msg = state.chatHistory.find((m) => m.id === messageId);
  const card = msg?.actions?.find((a) => a.id === actionCardId);
  if (card) {
    card.executed = true;
    card.executionResult = resultText;
  }
  saveClusterState(state);
  return state;
}
