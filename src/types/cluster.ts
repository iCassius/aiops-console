export type NodeStatus = "Ready" | "NotReady" | "Cordoned" | "Draining";
export type PodStatus = "Running" | "CrashLoopBackOff" | "Pending" | "Terminating";
export type AlertSeverity = "CRITICAL" | "WARNING" | "INFO";
export type AlertStatus = "FIRING" | "ACKNOWLEDGED" | "RESOLVED";
export type ChaosScenario =
  | "cpu_spike"
  | "oom_crash"
  | "node_down"
  | "gateway_5xx"
  | "reset_healthy";

export type OpsActionType =
  | "scale_deployment"
  | "restart_pod"
  | "rollback_deployment"
  | "cordon_node"
  | "drain_node"
  | "uncordon_node"
  | "ack_alert"
  | "resolve_alert"
  | "enable_rate_limit"
  | "auto_remediate_all";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type CopilotMode = "confirm" | "auto";
export type LlmMode = "live" | "fallback";

export interface ClusterNode {
  id: string;
  name: string;
  role: "control-plane" | "worker";
  ip: string;
  zone: string;
  status: NodeStatus;
  cpuPct: number;
  cpuCores: number;
  memPct: number;
  memGb: number;
  diskPct: number;
  tempC: number;
  uptime: string;
  kubeletVersion: string;
  podCount: number;
  maxPods: number;
}

export interface PodItem {
  id: string;
  name: string;
  deploymentId: string;
  nodeId: string;
  status: PodStatus;
  restarts: number;
  cpuPct: number;
  memMb: number;
  memLimitMb: number;
  age: string;
  reason?: string;
}

export interface DeploymentItem {
  id: string;
  name: string;
  namespace: string;
  description: string;
  version: string;
  previousVersion: string;
  desiredReplicas: number;
  readyReplicas: number;
  qps: number;
  p99Ms: number;
  errorRatePct: number;
  cpuPct: number;
  memPct: number;
  rateLimited: boolean;
  pods: PodItem[];
}

export interface MetricPoint {
  time: string;
  timestamp: number;
  cpuPct: number;
  memPct: number;
  qps: number;
  p99Ms: number;
  errorRatePct: number;
}

export interface AlertItem {
  id: string;
  rule: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  status: AlertStatus;
  targetType: "node" | "deployment" | "pod" | "cluster";
  targetId: string;
  targetName: string;
  metricValue: string;
  threshold: string;
  firedAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: "Operator" | "AI Copilot" | "Auto-Healer" | "Chaos Engine";
  action: OpsActionType | ChaosScenario | "system_init";
  target: string;
  summary: string;
  diff: string;
  status: "SUCCESS" | "FAILED" | "INFO";
}

export interface OpsActionCard {
  id: string;
  type: OpsActionType;
  title: string;
  description: string;
  risk: RiskLevel;
  command: string;
  payload: {
    action: OpsActionType;
    targetId?: string;
    podId?: string;
    replicas?: number;
    alertId?: string;
    enabled?: boolean;
  };
  executed?: boolean;
  executedAt?: string;
  executionResult?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  llmMode?: LlmMode;
  modelName?: string;
  actions?: OpsActionCard[];
  diagnosis?: {
    severity: "HEALTHY" | "WARNING" | "CRITICAL";
    rootCause?: string;
    evidence?: string[];
  };
}

export interface ClusterState {
  clusterName: string;
  region: string;
  k8sVersion: string;
  tickCount: number;
  lastUpdated: string;
  activeChaos: ChaosScenario[];
  nodes: ClusterNode[];
  deployments: DeploymentItem[];
  metrics: MetricPoint[];
  alerts: AlertItem[];
  auditLogs: AuditEntry[];
  chatHistory: ChatMessage[];
}

export interface LlmOverrideConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface OpsActionRequest {
  action: OpsActionType;
  targetId?: string;
  podId?: string;
  replicas?: number;
  alertId?: string;
  enabled?: boolean;
  actor?: "Operator" | "AI Copilot" | "Auto-Healer";
}

export interface OpsActionResult {
  ok: boolean;
  message: string;
  diff: string;
  state: ClusterState;
}
