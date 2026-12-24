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

  const healthyReply = (): CopilotReply => ({
    content: `集群 \`${state.clusterName}\` 当前运行正常：\n- 节点 ${state.nodes.filter((n) => n.status === "Ready").length}/${state.nodes.length} Ready\n- 活跃告警 0 条`,
    llmMode: "fallback",
    modelName: "Built-in Engine",
    actions: [],
  });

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

  if (q.includes("扩容") || q.includes("缩容") || q.includes("scale") || q.includes("副本")) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      hotDep ||
      state.deployments.find((d) => d.id === "order-service")!;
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

  if (q.includes("回滚") || q.includes("回退") || q.includes("rollback")) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      errDep ||
      state.deployments.find((d) => d.id === "api-gateway")!;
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

  if (q.includes("重启") || q.includes("restart") || q.includes("oom") || q.includes("崩溃")) {
    const dep =
      state.deployments.find((d) => q.includes(d.id)) ||
      crashDep ||
      state.deployments.find((d) => d.id === "payment-api")!;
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

  if (q.includes("节点") || q.includes("node-") || q.includes("排水") || q.includes("隔离") || q.includes("drain")) {
    const node =
      state.nodes.find((n) => q.includes(n.id)) ||
      badNodes[0] ||
      state.nodes.find((n) => n.id === "node-03")!;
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
            content: `你是简洁的运维助手。输出合法 JSON：{"content":"简短中文诊断","actions":[{"type":"scale_deployment|restart_pod|rollback_deployment|drain_node|uncordon_node|auto_remediate_all","title":"标题","description":"说明","risk":"LOW|MEDIUM|HIGH","command":"kubectl ...","payload":{"action":"...","targetId":"...","replicas":5}}]}。\n当前状态：\n${summarizeCluster(state)}`,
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
