import type {
  ClusterState,
  LlmMode,
  LlmOverrideConfig,
  OpsActionCard,
} from "@/types/cluster";

export interface CopilotReply {
  content: string;
  llmMode: LlmMode;
  modelName: string;
  actions: OpsActionCard[];
}

function makeCard(partial: Omit<OpsActionCard, "id">): OpsActionCard {
  return {
    id: `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ...partial,
  };
}

function summarizeCluster(state: ClusterState): string {
  const firing = state.alerts.filter((a) => a.status !== "RESOLVED");
  const nodes = state.nodes
    .map((n) => `${n.name}: ${n.status}, CPU=${n.cpuPct}%, MEM=${n.memPct}%`)
    .join("; ");
  const deps = state.deployments
    .map(
      (d) =>
        `${d.name}(${d.version}, prev=${d.previousVersion}): ${d.readyReplicas}/${d.desiredReplicas}, CPU=${d.cpuPct}%, P99=${d.p99Ms}ms, err=${d.errorRatePct}%`
    )
    .join("; ");
  return `Nodes: ${nodes}\nServices: ${deps}\nAlerts: ${firing.map((a) => `[${a.severity}] ${a.title}`).join(", ") || "none"}`;
}

const IGNORED_IDENTIFIERS = new Set([
  "pod",
  "pods",
  "node",
  "nodes",
  "deploy",
  "deployment",
  "deployments",
  "all",
  "svc",
  "service",
  "cluster",
  "prod-cluster-01",
  "v1",
  "v2",
  "api",
  "qps",
  "p99",
  "cpu",
  "mem",
  "oom",
  "5xx",
  "4xx",
  "http",
  "https",
  "k8s",
  "kubectl",
  "aiops",
]);

/** 严格提取用户输入的疑似服务名 / 节点名（覆盖中英文动作词 + 带连字符标识符） */
function extractMentionedIdentifiers(prompt: string): {
  serviceTokens: string[];
  nodeTokens: string[];
} {
  const nodeMatches = prompt.match(/\bnode[-_]?[a-z0-9-]+\b/gi) || [];
  const hyphenMatches = prompt.match(/\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+\b/gi) || [];

  const verbMatches = Array.from(
    prompt.matchAll(
      /(?:扩容|缩容|回滚|回退|重启|排水|隔离|恢复|检查|查看|诊断|操作|删除|scale|rollback|restart|drain|cordon|uncordon|check)\s+([a-z][a-z0-9_-]*)/gi
    )
  ).map((m) => m[1]);

  const serviceTokens = Array.from(
    new Set([...hyphenMatches, ...verbMatches].map((x) => x.toLowerCase()))
  ).filter((t) => !IGNORED_IDENTIFIERS.has(t) && !/^node[-_]?\d/.test(t) && !/^v\d+\.\d+/.test(t));

  return {
    nodeTokens: Array.from(
      new Set(nodeMatches.map((x) => x.toLowerCase().replace("_", "-")))
    ),
    serviceTokens,
  };
}

/** 寻找最接近的候选名称 */
function findClosestName(input: string, candidates: string[]): string | null {
  const lower = input.toLowerCase();
  const prefix = lower.split("-")[0];
  const hit = candidates.find(
    (c) => c.includes(lower) || lower.includes(c) || (prefix.length >= 3 && c.startsWith(prefix))
  );
  return hit || null;
}

export async function testBrowserLlmConnection(
  cfg: LlmOverrideConfig
): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const baseUrl = (cfg.baseUrl || "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return { ok: false, message: "未填写 Base URL，将使用内置模拟引擎。" };
  }
  const model = (cfg.model || "gpt-4o-mini").trim();
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const endpoint = baseUrl.endsWith("/v1")
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey?.trim()) headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply OK" }],
        max_tokens: 6,
      }),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return { ok: false, latencyMs, message: `HTTP ${res.status}，请检查端点或 CORS 设置。` };
    }
    return { ok: true, latencyMs, message: `连接成功（${latencyMs}ms）` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: `连接失败（可能为网络或 CORS 限制）：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function runLocalAiopsEngine(
  prompt: string,
  state: ClusterState
): CopilotReply {
  const q = prompt.toLowerCase();
  const firing = state.alerts.filter((a) => a.status !== "RESOLVED");
  const badNodes = state.nodes.filter((n) => n.status !== "Ready");
  const hotDep = state.deployments.find((d) => d.cpuPct >= 80 || d.p99Ms >= 260);
  const errDep = state.deployments.find((d) => d.errorRatePct >= 5);
  const crashDep = state.deployments.find((d) =>
    d.pods.some((p) => p.status === "CrashLoopBackOff")
  );

  const validServiceIds = state.deployments.map((d) => d.id);
  const validNodeIds = state.nodes.map((n) => n.id);
  const { serviceTokens, nodeTokens } = extractMentionedIdentifiers(prompt);

  // ===== 严格目标校验：严禁对不存在的服务/节点回退到其他目标！ =====
  const isNodeOp =
    q.includes("节点") || q.includes("drain") || q.includes("排水") || q.includes("隔离") || q.includes("恢复") || nodeTokens.length > 0;
  const isServiceOp =
    q.includes("扩容") || q.includes("缩容") || q.includes("scale") || q.includes("副本") ||
    q.includes("回滚") || q.includes("回退") || q.includes("rollback") ||
    q.includes("重启") || q.includes("restart") || serviceTokens.length > 0;

  if (nodeTokens.length > 0) {
    const unknownNode = nodeTokens.find((t) => !validNodeIds.includes(t));
    if (unknownNode) {
      const suggestion = findClosestName(unknownNode, validNodeIds);
      return {
        content: `未在集群中找到节点 \`${unknownNode}\`，已拦截操作且未生成变更指令。\n\n- 当前可用节点：${validNodeIds.map((id) => `\`${id}\``).join("、")}${suggestion ? `\n- 你是否想操作：\`${suggestion}\`？` : ""}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
  }

  if (serviceTokens.length > 0) {
    const unknownService = serviceTokens.find(
      (t) => !validServiceIds.includes(t) && !validNodeIds.includes(t)
    );
    if (unknownService) {
      const suggestion = findClosestName(unknownService, validServiceIds);
      return {
        content: `未在集群中找到服务 \`${unknownService}\`，已拦截操作且未生成变更指令。\n\n- 当前可用服务：${validServiceIds.map((id) => `\`${id}\``).join("、")}${suggestion ? `\n- 你是否想操作：\`${suggestion}\`？` : ""}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
  }

  const healthyReply = (): CopilotReply => ({
    content: `集群 \`${state.clusterName}\` 当前运行正常：\n- 节点 ${state.nodes.filter((n) => n.status === "Ready").length}/${state.nodes.length} Ready\n- 活跃告警 0 条`,
    llmMode: "fallback",
    modelName: "Built-in Engine",
    actions: [],
  });

  // 1. 一键全链路自愈
  if (q.includes("修复") || q.includes("自愈") || q.includes("fix all")) {
    if (!firing.length && !badNodes.length && !crashDep) return healthyReply();
    return {
      content: `检测到 ${firing.length} 条活跃告警，已生成一键自愈方案。`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [
        makeCard({
          type: "auto_remediate_all",
          title: "执行全部自愈修复",
          description: "回滚异常版本、扩容高负载服务、重启崩溃 Pod、恢复节点",
          risk: "MEDIUM",
          command: "aiops remediate --all",
          payload: { action: "auto_remediate_all" },
        }),
      ],
    };
  }

  // 2. 扩缩容
  if (isServiceOp && (q.includes("扩容") || q.includes("缩容") || q.includes("scale") || q.includes("副本"))) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      hotDep ||
      null;
    if (!dep) {
      return {
        content: `请明确指定要调整副本数的服务名称。\n\n- 当前可用服务：${validServiceIds.map((id) => `\`${id}\``).join("、")}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
    const m = prompt.match(/(\d+)/);
    const replicas = m
      ? Math.max(1, Math.min(8, Number(m[1])))
      : q.includes("缩容")
        ? Math.max(1, dep.desiredReplicas - 1)
        : Math.min(8, dep.desiredReplicas + 2);
    return {
      content: `\`${dep.name}\` 当前 ${dep.readyReplicas}/${dep.desiredReplicas} 副本，CPU ${dep.cpuPct}%。建议调整至 **${replicas}** 副本。`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [
        makeCard({
          type: "scale_deployment",
          title: `调整 ${dep.name} 为 ${replicas} 副本`,
          description: `${dep.desiredReplicas} → ${replicas} 副本`,
          risk: replicas > 6 ? "MEDIUM" : "LOW",
          command: `kubectl scale deploy/${dep.name} -n ${dep.namespace} --replicas=${replicas}`,
          payload: { action: "scale_deployment", targetId: dep.id, replicas },
        }),
      ],
    };
  }

  // 3. 回滚
  if (isServiceOp && (q.includes("回滚") || q.includes("回退") || q.includes("rollback"))) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      (q.includes("网关") ? state.deployments.find((d) => d.id === "api-gateway") : undefined) ||
      errDep ||
      null;
    if (!dep) {
      return {
        content: `未检测到异常版本服务，请明确指定需要回滚的服务名称。\n\n- 当前可用服务：${validServiceIds.map((id) => `\`${id}\``).join("、")}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
    return {
      content: `\`${dep.name}\` 当前版本 \`${dep.version}\`（错误率 ${dep.errorRatePct}%），可回滚至 \`${dep.previousVersion}\`。`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [
        makeCard({
          type: "rollback_deployment",
          title: `回滚 ${dep.name} 至 ${dep.previousVersion}`,
          description: `${dep.version} → ${dep.previousVersion}`,
          risk: "MEDIUM",
          command: `kubectl rollout undo deploy/${dep.name} -n ${dep.namespace}`,
          payload: { action: "rollback_deployment", targetId: dep.id },
        }),
      ],
    };
  }

  // 4. 重启 Pod
  if (q.includes("重启") || q.includes("restart") || q.includes("oom") || q.includes("崩溃")) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      crashDep ||
      null;
    if (!dep) {
      return {
        content: `未检测到崩溃 Pod，请指定要重启的服务名称。\n\n- 当前可用服务：${validServiceIds.map((id) => `\`${id}\``).join("、")}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
    const pod = dep.pods.find((p) => p.status !== "Running") || dep.pods[0];
    return {
      content: `定位到 \`${pod.name}\`（状态：${pod.status}${pod.reason ? ` / ${pod.reason}` : ""}），建议滚动重启。`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [
        makeCard({
          type: "restart_pod",
          title: `重启 ${pod.name}`,
          description: `恢复 ${dep.name} 可用副本`,
          risk: "LOW",
          command: `kubectl delete pod ${pod.name} -n ${dep.namespace}`,
          payload: { action: "restart_pod", targetId: dep.id, podId: pod.id },
        }),
      ],
    };
  }

  // 5. 节点操作
  if (isNodeOp) {
    const node =
      state.nodes.find((n) => q.includes(n.id)) ||
      badNodes[0] ||
      null;
    if (!node) {
      return {
        content: `请明确指定要操作的节点名称。\n\n- 当前可用节点：${validNodeIds.map((id) => `\`${id}\``).join("、")}`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [],
      };
    }
    if (q.includes("恢复") || q.includes("uncordon")) {
      return {
        content: `可将 \`${node.name}\` 恢复为 Ready 状态。`,
        llmMode: "fallback",
        modelName: "Built-in Engine",
        actions: [
          makeCard({
            type: "uncordon_node",
            title: `恢复节点 ${node.name}`,
            description: "标记为 Ready 并恢复调度",
            risk: "LOW",
            command: `kubectl uncordon ${node.name}`,
            payload: { action: "uncordon_node", targetId: node.id },
          }),
        ],
      };
    }
    return {
      content: `\`${node.name}\` 当前状态 **${node.status}**，承载 ${node.podCount} 个 Pod。可执行排水迁移负载。`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [
        makeCard({
          type: "drain_node",
          title: `排水节点 ${node.name}`,
          description: "驱逐并迁移节点上的 Pod",
          risk: "HIGH",
          command: `kubectl drain ${node.name} --ignore-daemonsets`,
          payload: { action: "drain_node", targetId: node.id },
        }),
      ],
    };
  }

  const isDiagnosticQuery =
    q.includes("告警") ||
    q.includes("异常") ||
    q.includes("状态") ||
    q.includes("健康") ||
    q.includes("巡检") ||
    q.includes("分析") ||
    q.includes("诊断") ||
    q.includes("根因") ||
    q.includes("延迟") ||
    q.includes("错误") ||
    q.includes("5xx") ||
    q.includes("status") ||
    q.includes("health") ||
    q.includes("alert") ||
    q.includes("diagnos");

  if (!isDiagnosticQuery) {
    return {
      content: `暂未识别到明确的运维目标或操作意图，已安全兜底且未生成任何变更指令。\n\n你可以尝试：\n- 巡检与诊断：\`集群状态\`、\`分析告警\`\n- 服务操作：\`扩容 order-service 到 5\`、\`回滚 api-gateway\`、\`重启 payment-api\`\n- 节点操作：\`排水 node-03\`、\`恢复 node-03\`\n- 可用服务：${validServiceIds.map((id) => `\`${id}\``).join("、")}`,
      llmMode: "fallback",
      modelName: "Built-in Engine",
      actions: [],
    };
  }

  if (!firing.length && !badNodes.length) return healthyReply();

  const actions: OpsActionCard[] = [];
  const lines: string[] = [];

  if (errDep) {
    lines.push(`- \`${errDep.name}\` 错误率 ${errDep.errorRatePct}%，建议回滚至 ${errDep.previousVersion}`);
    actions.push(
      makeCard({
        type: "rollback_deployment",
        title: `回滚 ${errDep.name} 至 ${errDep.previousVersion}`,
        description: `当前错误率 ${errDep.errorRatePct}%`,
        risk: "MEDIUM",
        command: `kubectl rollout undo deploy/${errDep.name} -n ${errDep.namespace}`,
        payload: { action: "rollback_deployment", targetId: errDep.id },
      })
    );
  }
  if (crashDep) {
    const pod = crashDep.pods.find((p) => p.status === "CrashLoopBackOff")!;
    lines.push(`- \`${pod.name}\` 处于 CrashLoopBackOff（${pod.reason || "OOMKilled"}）`);
    actions.push(
      makeCard({
        type: "restart_pod",
        title: `重启 ${pod.name}`,
        description: `恢复 ${crashDep.name} 可用副本`,
        risk: "LOW",
        command: `kubectl delete pod ${pod.name} -n ${crashDep.namespace}`,
        payload: { action: "restart_pod", targetId: crashDep.id, podId: pod.id },
      })
    );
  }
  if (hotDep) {
    const target = Math.min(6, hotDep.desiredReplicas + 2);
    lines.push(`- \`${hotDep.name}\` CPU ${hotDep.cpuPct}% / P99 ${hotDep.p99Ms}ms，建议扩容至 ${target} 副本`);
    actions.push(
      makeCard({
        type: "scale_deployment",
        title: `扩容 ${hotDep.name} 至 ${target} 副本`,
        description: "缓解计算压力与延迟",
        risk: "LOW",
        command: `kubectl scale deploy/${hotDep.name} -n ${hotDep.namespace} --replicas=${target}`,
        payload: { action: "scale_deployment", targetId: hotDep.id, replicas: target },
      })
    );
  }
  for (const n of badNodes) {
    if (n.status === "NotReady") {
      lines.push(`- 节点 \`${n.name}\` 失联，建议排水迁移或恢复`);
      actions.push(
        makeCard({
          type: "drain_node",
          title: `排水节点 ${n.name}`,
          description: "迁移负载至健康节点",
          risk: "HIGH",
          command: `kubectl drain ${n.name} --ignore-daemonsets`,
          payload: { action: "drain_node", targetId: n.id },
        })
      );
    }
  }

  return {
    content: `当前共 **${firing.length} 条活跃告警**：\n${lines.join("\n")}`,
    llmMode: "fallback",
    modelName: "Built-in Engine",
    actions,
  };
}

export async function generateBrowserCopilotReply(
  prompt: string,
  state: ClusterState,
  cfg: LlmOverrideConfig
): Promise<CopilotReply> {
  const baseUrl = (cfg.baseUrl || "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return runLocalAiopsEngine(prompt, state);
  }
  const model = (cfg.model || "gpt-4o-mini").trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const endpoint = baseUrl.endsWith("/v1")
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey?.trim()) headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `你是简洁的运维助手。若用户指定的服务/节点不存在，必须返回空 actions 数组并提示可用目标列表。输出合法 JSON：{"content":"简短中文诊断","actions":[{"type":"scale_deployment|restart_pod|rollback_deployment|drain_node|uncordon_node|auto_remediate_all","title":"标题","description":"说明","risk":"LOW|MEDIUM|HIGH","command":"kubectl ...","payload":{"action":"...","targetId":"...","replicas":5}}]}。\n当前状态：\n${summarizeCluster(state)}`,
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data?.choices?.[0]?.message?.content?.trim() || "";
    const parsed = JSON.parse(
      raw.replace(/^```json\s*/i, "").replace(/```$/, "").trim()
    ) as Partial<CopilotReply>;
    return {
      content: parsed.content || raw || "已完成分析。",
      llmMode: "live",
      modelName: model,
      actions: Array.isArray(parsed.actions)
        ? parsed.actions.map((a) =>
            makeCard({
              type: a.type,
              title: a.title,
              description: a.description,
              risk: a.risk || "MEDIUM",
              command: a.command || "",
              payload: a.payload || { action: a.type },
            })
          )
        : [],
    };
  } catch {
    const fb = runLocalAiopsEngine(prompt, state);
    fb.content = `已降级至内置引擎。\n\n${fb.content}`;
    return fb;
  } finally {
    clearTimeout(timer);
  }
}
