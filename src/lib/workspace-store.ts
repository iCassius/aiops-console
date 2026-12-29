import type { ChatMessage } from "@/types/cluster";
import type {
  AppFiles,
  AppSnapshot,
  AppTemplateKind,
  ProjectThread,
  WorkspaceProject,
  WorkspaceState,
} from "@/types/workspace";
import {
  applyIterationPrompt,
  build2048Files,
  buildMarkdownFiles,
  buildPomodoroFiles,
  buildTaskManagerFiles,
  detectTemplateKind,
} from "./app-templates";

const STORAGE_KEY = "demo-platform-workspace-v4";

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 预置示例项目（明确标记 origin: "sample" / "simulated"，与新建的 "live" 现场生成项目严格区分） */
export function createSeedWorkspace(): WorkspaceState {
  const t = (offsetMin: number) =>
    new Date(Date.now() - offsetMin * 60 * 1000).toISOString();

  const g2048v1 = build2048Files({ light: false, undo: false, grid5: false, showSteps: false });
  const g2048v2 = build2048Files({ light: false, undo: true, grid5: false, showSteps: true });
  const g2048v3 = build2048Files({ light: true, undo: true, grid5: false, showSteps: true });

  const project2048: WorkspaceProject = {
    id: "proj-2048",
    name: "2048 小游戏",
    kind: "2048",
    origin: "sample",
    description: "预置示例：方向键 / WASD / 滑动操作",
    updatedAt: t(12),
    currentVersion: 2,
    snapshots: [
      {
        id: "snap-2048-v1",
        version: 1,
        label: "v1 初始示例",
        prompt: "帮我做一个可以正常玩的 2048 游戏",
        createdAt: t(35),
        files: { ...g2048v1 },
        engine: "sample",
      },
      {
        id: "snap-2048-v2",
        version: 2,
        label: "v2 增加撤销与步数",
        prompt: "增加撤销上一步功能并显示步数统计",
        createdAt: t(20),
        files: { ...g2048v2 },
        engine: "sample",
      },
      {
        id: "snap-2048-v3",
        version: 3,
        label: "v3 浅色主题试验",
        prompt: "切换为浅色主题看看效果",
        createdAt: t(12),
        files: { ...g2048v3 },
        engine: "sample",
      },
    ],
    threads: [
      {
        id: "th-2048-main",
        title: "初始示例与撤销迭代",
        updatedAt: t(20),
        appMessages: [
          {
            id: "m-2048-1",
            role: "user",
            content: "帮我做一个可以正常玩的 2048 游戏",
            timestamp: t(35),
          },
          {
            id: "m-2048-2",
            role: "assistant",
            content: "【预置示例】已载入 **2048 小游戏 (v1)**。\n\n如需验证真实 AI 现场生成，请点击左侧 **「+ 新建」** 创建空项目并输入需求（直连实时推理服务）。",
            timestamp: t(35),
            snapshotVersion: 1,
            engine: "sample",
          },
          {
            id: "m-2048-3",
            role: "user",
            content: "增加撤销上一步功能并显示步数统计",
            timestamp: t(20),
          },
          {
            id: "m-2048-4",
            role: "assistant",
            content: "【预置示例】已更新至 **v2**：启用撤销上一步功能并显示步数统计。",
            timestamp: t(20),
            snapshotVersion: 2,
            engine: "sample",
          },
        ],
      },
      {
        id: "th-2048-theme",
        title: "主题配色调整",
        updatedAt: t(12),
        appMessages: [
          {
            id: "m-2048-5",
            role: "user",
            content: "切换为浅色主题看看效果",
            timestamp: t(12),
          },
          {
            id: "m-2048-6",
            role: "assistant",
            content: "【预置示例】已保存浅色主题快照 **v3**，可在「版本」标签页切换恢复。",
            timestamp: t(12),
            snapshotVersion: 3,
            engine: "sample",
          },
        ],
      },
    ],
  };

  const projectOps: WorkspaceProject = {
    id: "proj-cluster-ops",
    name: "AIOps 集群运维",
    kind: "cluster-ops",
    origin: "simulated",
    description: "浏览器内模拟演示：指标、告警、回滚与审计",
    updatedAt: t(15),
    threads: [
      {
        id: "th-ops-patrol",
        title: "日常巡检与状态检查",
        updatedAt: t(15),
        opsMessages: [
          {
            id: "ops-m-1",
            role: "assistant",
            content:
              "【模拟演示】已接入浏览器内模拟集群 `prod-cluster-01`。\n\n可在右上角 **故障注入** 触发网关 5xx 等场景，再通过自然语言诊断、回滚或扩容。不存在的服务名或节点名会被严格拦截。",
            timestamp: t(15),
            llmMode: "fallback",
            modelName: "Built-in Rule Engine",
          },
        ],
      },
      {
        id: "th-ops-drill",
        title: "网关 5xx 故障演练",
        updatedAt: t(55),
        opsMessages: [
          {
            id: "ops-m-2",
            role: "user",
            content: "如果出现网关 5xx 异常应该怎么处理？",
            timestamp: t(56),
          },
          {
            id: "ops-m-3",
            role: "assistant",
            content:
              "建议按以下顺序处置：\n- 先通过 `分析告警` 确认是否由新版本发布引发\n- 若为版本回归（如 `v2.4.2`），优先执行 `回滚 api-gateway`\n- 必要时配合应急限流与审计日志复盘",
            timestamp: t(55),
            llmMode: "fallback",
            modelName: "Built-in Rule Engine",
          },
        ],
      },
    ],
  };

  const tasksV1 = buildTaskManagerFiles({ light: false, showExport: false, showStats: false });
  const tasksV2 = buildTaskManagerFiles({ light: false, showExport: true, showStats: true });

  const projectTasks: WorkspaceProject = {
    id: "proj-tasks",
    name: "任务管理应用",
    kind: "tasks",
    origin: "sample",
    description: "预置示例：增删改查、优先级与导出 JSON",
    updatedAt: t(40),
    currentVersion: 2,
    snapshots: [
      {
        id: "snap-tasks-v1",
        version: 1,
        label: "v1 初始示例",
        prompt: "生成一个任务管理应用，支持增删改查和搜索",
        createdAt: t(48),
        files: { ...tasksV1 },
        engine: "sample",
      },
      {
        id: "snap-tasks-v2",
        version: 2,
        label: "v2 增加统计与导出",
        prompt: "加上顶部任务统计栏和导出 JSON 按钮",
        createdAt: t(40),
        files: { ...tasksV2 },
        engine: "sample",
      },
    ],
    threads: [
      {
        id: "th-tasks-main",
        title: "增删改查与导出",
        updatedAt: t(40),
        appMessages: [
          {
            id: "m-tasks-1",
            role: "user",
            content: "生成一个任务管理应用，支持增删改查和搜索",
            timestamp: t(48),
          },
          {
            id: "m-tasks-2",
            role: "assistant",
            content: "【预置示例】已载入 **任务管理应用 (v1)**。",
            timestamp: t(48),
            snapshotVersion: 1,
            engine: "sample",
          },
          {
            id: "m-tasks-3",
            role: "user",
            content: "加上顶部任务统计栏和导出 JSON 按钮",
            timestamp: t(40),
          },
          {
            id: "m-tasks-4",
            role: "assistant",
            content: "【预置示例】已更新至 **v2**：显示统计栏与导出 JSON 按钮。",
            timestamp: t(40),
            snapshotVersion: 2,
            engine: "sample",
          },
        ],
      },
    ],
  };

  const projectPomo: WorkspaceProject = {
    id: "proj-pomodoro",
    name: "番茄钟计时器",
    kind: "pomodoro",
    origin: "sample",
    description: "预置示例：25/5/15 分钟切换",
    updatedAt: t(95),
    currentVersion: 1,
    snapshots: [
      {
        id: "snap-pomo-v1",
        version: 1,
        label: "v1 初始示例",
        prompt: "做一个简洁的番茄钟专注计时器",
        createdAt: t(95),
        files: { ...buildPomodoroFiles() },
        engine: "sample",
      },
    ],
    threads: [
      {
        id: "th-pomo-main",
        title: "专注倒计时初版",
        updatedAt: t(95),
        appMessages: [
          {
            id: "m-pomo-1",
            role: "user",
            content: "做一个简洁的番茄钟专注计时器",
            timestamp: t(95),
          },
          {
            id: "m-pomo-2",
            role: "assistant",
            content: "【预置示例】已载入 **番茄钟计时器 (v1)**。",
            timestamp: t(95),
            snapshotVersion: 1,
            engine: "sample",
          },
        ],
      },
    ],
  };

  const projectMd: WorkspaceProject = {
    id: "proj-markdown",
    name: "Markdown 便签",
    kind: "markdown",
    origin: "sample",
    description: "预置示例：分栏编辑与导出 .md",
    updatedAt: t(140),
    currentVersion: 1,
    snapshots: [
      {
        id: "snap-md-v1",
        version: 1,
        label: "v1 初始示例",
        prompt: "帮我做一个 Markdown 便签应用，支持导出",
        createdAt: t(140),
        files: { ...buildMarkdownFiles() },
        engine: "sample",
      },
    ],
    threads: [
      {
        id: "th-md-main",
        title: "实时预览与导出",
        updatedAt: t(140),
        appMessages: [
          {
            id: "m-md-1",
            role: "user",
            content: "帮我做一个 Markdown 便签应用，支持导出",
            timestamp: t(140),
          },
          {
            id: "m-md-2",
            role: "assistant",
            content: "【预置示例】已载入 **Markdown 便签 (v1)**。",
            timestamp: t(140),
            snapshotVersion: 1,
            engine: "sample",
          },
        ],
      },
    ],
  };

  return {
    projects: [project2048, projectOps, projectTasks, projectPomo, projectMd],
    activeProjectId: project2048.id,
    activeThreadId: project2048.threads[0].id,
  };
}

export function loadWorkspaceState(): WorkspaceState {
  if (typeof window === "undefined") return createSeedWorkspace();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceState;
      if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt state
  }
  const seed = createSeedWorkspace();
  saveWorkspaceState(seed);
  return seed;
}

export function saveWorkspaceState(state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error
  }
}

/** 创建全新的「空项目」（origin: "live"），等待真实模型现场生成，不预填任何假代码！ */
export function createBlankLiveProject(prompt: string): WorkspaceProject {
  const kind: AppTemplateKind = detectTemplateKind(prompt);
  const now = new Date().toISOString();
  const cleanName =
    prompt
      .replace(/^(帮我|请|做|生成|创建|写)(一个|个)?/g, "")
      .trim()
      .slice(0, 18) || "新 React 应用";

  return {
    id: uid("live"),
    name: cleanName,
    kind,
    origin: "live",
    description: prompt.slice(0, 48),
    updatedAt: now,
    currentVersion: 0,
    snapshots: [],
    threads: [
      {
        id: uid("th"),
        title: "现场生成",
        updatedAt: now,
        appMessages: [
          {
            id: uid("msg"),
            role: "user",
            content: prompt,
            timestamp: now,
          },
        ],
      },
    ],
  };
}

export function appendAppUserMessage(
  project: WorkspaceProject,
  threadId: string,
  prompt: string
): WorkspaceProject {
  const now = new Date().toISOString();
  return {
    ...project,
    updatedAt: now,
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            updatedAt: now,
            appMessages: [
              ...(th.appMessages || []),
              { id: uid("msg"), role: "user", content: prompt, timestamp: now },
            ],
          }
        : th
    ),
  };
}

export function applyLiveGenerationToProject(
  project: WorkspaceProject,
  threadId: string,
  payload: {
    prompt: string;
    summary: string;
    files: AppFiles;
    model: string;
    latencyMs: number;
    totalTokens: number;
  }
): WorkspaceProject {
  const now = new Date().toISOString();
  const existing = project.snapshots || [];
  const nextVersion =
    existing.length > 0
      ? Math.max(...existing.map((s) => s.version), project.currentVersion || 0) + 1
      : 1;

  const snap: AppSnapshot = {
    id: uid("snap"),
    version: nextVersion,
    label: `v${nextVersion} ${payload.summary.slice(0, 22)}`,
    prompt: payload.prompt,
    createdAt: now,
    files: payload.files,
    engine: "live",
    model: payload.model,
    latencyMs: payload.latencyMs,
    totalTokens: payload.totalTokens,
  };

  const fileNames = Object.keys(payload.files).join("、");
  return {
    ...project,
    origin: "live",
    updatedAt: now,
    currentVersion: nextVersion,
    snapshots: [...existing, snap],
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            updatedAt: now,
            appMessages: [
              ...(th.appMessages || []),
              {
                id: uid("msg"),
                role: "assistant",
                content: `已现场生成 **v${nextVersion}**：${payload.summary}\n\n独立源码文件：${fileNames}`,
                timestamp: now,
                snapshotVersion: nextVersion,
                engine: "live",
                model: payload.model,
                latencyMs: payload.latencyMs,
                totalTokens: payload.totalTokens,
              },
            ],
          }
        : th
    ),
  };
}

export function appendLiveErrorToProject(
  project: WorkspaceProject,
  threadId: string,
  errorMessage: string
): WorkspaceProject {
  const now = new Date().toISOString();
  return {
    ...project,
    updatedAt: now,
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            updatedAt: now,
            appMessages: [
              ...(th.appMessages || []),
              {
                id: uid("msg"),
                role: "assistant",
                content: `现场生成失败（未做假降级替换）：\n${errorMessage}`,
                timestamp: now,
                engine: "error",
              },
            ],
          }
        : th
    ),
  };
}

export function createNewThread(project: WorkspaceProject, title?: string): {
  project: WorkspaceProject;
  threadId: string;
} {
  const now = new Date().toISOString();
  const threadId = uid("th");
  const idx = project.threads.length + 1;
  const newThread: ProjectThread =
    project.kind === "cluster-ops"
      ? {
          id: threadId,
          title: title || `运维会话 ${idx}`,
          updatedAt: now,
          opsMessages: [
            {
              id: uid("msg"),
              role: "assistant",
              content: "新运维会话已创建，可直接输入巡检、诊断或变更指令。",
              timestamp: now,
              llmMode: "fallback",
              modelName: "Built-in Rule Engine",
            },
          ],
        }
      : {
          id: threadId,
          title: title || `迭代会话 ${idx}`,
          updatedAt: now,
          appMessages: [
            {
              id: uid("msg"),
              role: "assistant",
              content: `已在 **${project.name}** 下创建新会话（当前基准版本 **v${project.currentVersion || 0}**），请描述你想做的修改。`,
              timestamp: now,
              engine: project.origin === "live" ? "live" : "sample",
            },
          ],
        };

  return {
    threadId,
    project: {
      ...project,
      updatedAt: now,
      threads: [newThread, ...project.threads],
    },
  };
}

/** 仅用于预置 sample 项目的本地快速演示迭代 */
export function iterateSampleProjectInThread(
  project: WorkspaceProject,
  threadId: string,
  prompt: string
): WorkspaceProject {
  if (project.kind === "cluster-ops" || !project.snapshots?.length) return project;
  const curVer = project.currentVersion || 1;
  const currentSnap =
    project.snapshots.find((s) => s.version === curVer) ||
    project.snapshots[project.snapshots.length - 1];
  const nextVersion =
    Math.max(...project.snapshots.map((s) => s.version), curVer) + 1;
  const now = new Date().toISOString();

  const legacyFiles = {
    "index.html": currentSnap.files["index.html"] || "",
    "styles.css": currentSnap.files["styles.css"] || "",
    "app.js": currentSnap.files["app.js"] || "",
  };
  const { files, summary } = applyIterationPrompt(
    project.kind,
    project.name,
    legacyFiles,
    prompt
  );

  const newSnap: AppSnapshot = {
    id: uid("snap"),
    version: nextVersion,
    label: `v${nextVersion} ${summary.slice(0, 18)}`,
    prompt,
    createdAt: now,
    files: { ...files },
    engine: "sample",
  };

  return {
    ...project,
    updatedAt: now,
    currentVersion: nextVersion,
    snapshots: [...project.snapshots, newSnap],
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            updatedAt: now,
            appMessages: [
              ...(th.appMessages || []),
              { id: uid("msg"), role: "user", content: prompt, timestamp: now },
              {
                id: uid("msg"),
                role: "assistant",
                content: `【预置示例】已更新至 **v${nextVersion}**：${summary}。`,
                timestamp: now,
                snapshotVersion: nextVersion,
                engine: "sample",
              },
            ],
          }
        : th
    ),
  };
}

export function restoreProjectVersionInThread(
  project: WorkspaceProject,
  threadId: string,
  targetVersion: number
): WorkspaceProject {
  if (!project.snapshots?.length) return project;
  const target = project.snapshots.find((s) => s.version === targetVersion);
  if (!target) return project;
  const curVer = project.currentVersion || 1;
  const nextVersion =
    Math.max(...project.snapshots.map((s) => s.version), curVer) + 1;
  const now = new Date().toISOString();

  const restoredSnap: AppSnapshot = {
    id: uid("snap"),
    version: nextVersion,
    label: `v${nextVersion} 恢复自 v${targetVersion}`,
    prompt: `恢复至历史版本 v${targetVersion}`,
    createdAt: now,
    files: JSON.parse(JSON.stringify(target.files)),
    restoredFromVersion: targetVersion,
    engine: target.engine || "sample",
  };

  return {
    ...project,
    updatedAt: now,
    currentVersion: nextVersion,
    snapshots: [...project.snapshots, restoredSnap],
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            updatedAt: now,
            appMessages: [
              ...(th.appMessages || []),
              {
                id: uid("msg"),
                role: "assistant",
                content: `已恢复至 **v${targetVersion}** 的内容，并创建新快照 **v${nextVersion}**（原历史版本全部保留）。`,
                timestamp: now,
                snapshotVersion: nextVersion,
                engine: target.engine,
              },
            ],
          }
        : th
    ),
  };
}

export function appendOpsMessageToThread(
  project: WorkspaceProject,
  threadId: string,
  msg: Omit<ChatMessage, "id" | "timestamp">
): { project: WorkspaceProject; messageId: string } {
  const messageId = uid("msg");
  const now = new Date().toISOString();
  return {
    messageId,
    project: {
      ...project,
      updatedAt: now,
      threads: project.threads.map((th) =>
        th.id === threadId
          ? {
              ...th,
              updatedAt: now,
              opsMessages: [
                ...(th.opsMessages || []),
                { id: messageId, timestamp: now, ...msg },
              ].slice(-40),
            }
          : th
      ),
    },
  };
}

export function markOpsCardExecutedInThread(
  project: WorkspaceProject,
  threadId: string,
  messageId: string,
  actionCardId: string,
  resultText: string
): WorkspaceProject {
  return {
    ...project,
    threads: project.threads.map((th) =>
      th.id === threadId
        ? {
            ...th,
            opsMessages: (th.opsMessages || []).map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    actions: m.actions?.map((a) =>
                      a.id === actionCardId
                        ? { ...a, executed: true, executionResult: resultText }
                        : a
                    ),
                  }
                : m
            ),
          }
        : th
    ),
  };
}
