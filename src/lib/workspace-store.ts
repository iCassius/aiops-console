import type {
  AppProject,
  AppSnapshot,
  AppTemplateKind,
  WorkspaceState,
} from "@/types/workspace";
import {
  applyIterationPrompt,
  build2048Files,
  buildMarkdownFiles,
  buildPomodoroFiles,
  buildTaskManagerFiles,
  detectTemplateKind,
  generateFilesForKind,
} from "./app-templates";

const STORAGE_KEY = "demo-platform-workspace-v1";

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 预置一个已经“真实使用过”的样例项目库（包含 2048、任务管理、番茄钟、Markdown 便签） */
export function createSeedWorkspace(): WorkspaceState {
  const t = (offsetMin: number) =>
    new Date(Date.now() - offsetMin * 60 * 1000).toISOString();

  // 项目 1：2048 游戏（v1 → v2）
  const g2048v1 = build2048Files({ light: false, undo: false, grid5: false, showSteps: false });
  const g2048v2 = build2048Files({ light: false, undo: true, grid5: false, showSteps: true });
  const project2048: AppProject = {
    id: "proj-2048",
    name: "2048 小游戏",
    kind: "2048",
    description: "方向键 / WASD / 触控操作，支持撤销与最高分记录",
    updatedAt: t(18),
    currentVersion: 2,
    snapshots: [
      {
        id: "snap-2048-v1",
        version: 1,
        label: "v1 初始生成",
        prompt: "帮我做一个可以正常玩的 2048 游戏",
        createdAt: t(25),
        files: g2048v1,
      },
      {
        id: "snap-2048-v2",
        version: 2,
        label: "v2 增加撤销与步数",
        prompt: "增加撤销上一步功能并显示步数统计",
        createdAt: t(18),
        files: g2048v2,
      },
    ],
    messages: [
      {
        id: "m-2048-1",
        role: "user",
        content: "帮我做一个可以正常玩的 2048 游戏",
        timestamp: t(25),
      },
      {
        id: "m-2048-2",
        role: "assistant",
        content: "已生成 **2048 小游戏 (v1)**：支持 4×4 / 5×5 棋盘、方向键/WASD/触控按钮、计分、最高分本地持久化与胜负判定。",
        timestamp: t(25),
        snapshotVersion: 1,
      },
      {
        id: "m-2048-3",
        role: "user",
        content: "增加撤销上一步功能并显示步数统计",
        timestamp: t(18),
      },
      {
        id: "m-2048-4",
        role: "assistant",
        content: "已迭代至 **v2**：已启用撤销上一步功能；显示步数统计。",
        timestamp: t(18),
        snapshotVersion: 2,
      },
    ],
  };

  // 项目 2：任务管理应用（v1 → v2）
  const tasksV1 = buildTaskManagerFiles({ light: false, showExport: false, showStats: false });
  const tasksV2 = buildTaskManagerFiles({ light: false, showExport: true, showStats: true });
  const projectTasks: AppProject = {
    id: "proj-tasks",
    name: "任务管理应用",
    kind: "tasks",
    description: "增删改查、优先级、搜索筛选、导出 JSON 与本地持久化",
    updatedAt: t(40),
    currentVersion: 2,
    snapshots: [
      {
        id: "snap-tasks-v1",
        version: 1,
        label: "v1 初始生成",
        prompt: "生成一个任务管理应用，支持增删改查和搜索",
        createdAt: t(46),
        files: tasksV1,
      },
      {
        id: "snap-tasks-v2",
        version: 2,
        label: "v2 增加统计与导出",
        prompt: "加上顶部任务统计栏和导出 JSON 按钮",
        createdAt: t(40),
        files: tasksV2,
      },
    ],
    messages: [
      {
        id: "m-tasks-1",
        role: "user",
        content: "生成一个任务管理应用，支持增删改查和搜索",
        timestamp: t(46),
      },
      {
        id: "m-tasks-2",
        role: "assistant",
        content: "已生成 **任务管理应用 (v1)**：支持新增任务、优先级标记、完成状态切换、搜索筛选与 `localStorage` 自动保存。",
        timestamp: t(46),
        snapshotVersion: 1,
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
        content: "已迭代至 **v2**：显示任务统计栏；增加导出 JSON 功能。",
        timestamp: t(40),
        snapshotVersion: 2,
      },
    ],
  };

  // 项目 3：番茄钟
  const projectPomo: AppProject = {
    id: "proj-pomodoro",
    name: "番茄钟计时器",
    kind: "pomodoro",
    description: "25/5/15 分钟切换与专注轮次统计",
    updatedAt: t(90),
    currentVersion: 1,
    snapshots: [
      {
        id: "snap-pomo-v1",
        version: 1,
        label: "v1 初始生成",
        prompt: "做一个简洁的番茄钟专注计时器",
        createdAt: t(90),
        files: buildPomodoroFiles(),
      },
    ],
    messages: [
      {
        id: "m-pomo-1",
        role: "user",
        content: "做一个简洁的番茄钟专注计时器",
        timestamp: t(90),
      },
      {
        id: "m-pomo-2",
        role: "assistant",
        content: "已生成 **番茄钟计时器 (v1)**：支持专注/短休/长休切换，完成轮次自动保存在本地。",
        timestamp: t(90),
        snapshotVersion: 1,
      },
    ],
  };

  // 项目 4：Markdown 便签
  const projectMd: AppProject = {
    id: "proj-markdown",
    name: "Markdown 便签",
    kind: "markdown",
    description: "分栏编辑与实时预览，支持导出 .md",
    updatedAt: t(140),
    currentVersion: 1,
    snapshots: [
      {
        id: "snap-md-v1",
        version: 1,
        label: "v1 初始生成",
        prompt: "帮我做一个 Markdown 便签应用，支持导出",
        createdAt: t(140),
        files: buildMarkdownFiles(),
      },
    ],
    messages: [
      {
        id: "m-md-1",
        role: "user",
        content: "帮我做一个 Markdown 便签应用，支持导出",
        timestamp: t(140),
      },
      {
        id: "m-md-2",
        role: "assistant",
        content: "已生成 **Markdown 便签 (v1)**：支持实时分栏预览、本地保存与导出 `.md`。",
        timestamp: t(140),
        snapshotVersion: 1,
      },
    ],
  };

  return {
    projects: [project2048, projectTasks, projectPomo, projectMd],
    activeMode: "app",
    activeProjectId: project2048.id,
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

export function createProjectFromPrompt(
  prompt: string,
  forcedKind?: AppTemplateKind
): AppProject {
  const kind = forcedKind || detectTemplateKind(prompt);
  const nameMap: Record<AppTemplateKind, string> = {
    "2048": "2048 小游戏",
    tasks: "任务管理应用",
    pomodoro: "番茄钟计时器",
    markdown: "Markdown 便签",
    generic: prompt.replace(/^(帮我|请|做|生成|创建)(一个|个)?/g, "").trim().slice(0, 14) || "新 Web 应用",
  };
  const now = new Date().toISOString();
  const title = nameMap[kind];
  const files = generateFilesForKind(kind, title);
  return {
    id: uid("proj"),
    name: title,
    kind,
    description: prompt.slice(0, 42),
    updatedAt: now,
    currentVersion: 1,
    snapshots: [
      {
        id: uid("snap"),
        version: 1,
        label: "v1 初始生成",
        prompt,
        createdAt: now,
        files,
      },
    ],
    messages: [
      {
        id: uid("msg"),
        role: "user",
        content: prompt,
        timestamp: now,
      },
      {
        id: uid("msg"),
        role: "assistant",
        content: `已生成 **${title} (v1)**。\n\n你可以在右侧切换「预览 / 代码 / 版本」查看产物，也可以继续输入指令迭代修改（如：切换为浅色主题、增加撤销/导出功能等）。`,
        timestamp: now,
        snapshotVersion: 1,
      },
    ],
  };
}

export function iterateProject(
  project: AppProject,
  prompt: string
): AppProject {
  const currentSnap =
    project.snapshots.find((s) => s.version === project.currentVersion) ||
    project.snapshots[project.snapshots.length - 1];
  const nextVersion =
    Math.max(...project.snapshots.map((s) => s.version), project.currentVersion) + 1;
  const now = new Date().toISOString();

  const { files, summary } = applyIterationPrompt(
    project.kind,
    project.name,
    currentSnap.files,
    prompt
  );

  const newSnap: AppSnapshot = {
    id: uid("snap"),
    version: nextVersion,
    label: `v${nextVersion} ${summary.slice(0, 18)}`,
    prompt,
    createdAt: now,
    files,
  };

  return {
    ...project,
    updatedAt: now,
    currentVersion: nextVersion,
    snapshots: [...project.snapshots, newSnap],
    messages: [
      ...project.messages,
      { id: uid("msg"), role: "user", content: prompt, timestamp: now },
      {
        id: uid("msg"),
        role: "assistant",
        content: `已更新至 **v${nextVersion}**：${summary}。\n\n历史版本已保留，可随时在「版本」标签页一键恢复。`,
        timestamp: now,
        snapshotVersion: nextVersion,
      },
    ],
  };
}

export function restoreProjectVersion(
  project: AppProject,
  targetVersion: number
): AppProject {
  const target = project.snapshots.find((s) => s.version === targetVersion);
  if (!target) return project;
  const nextVersion =
    Math.max(...project.snapshots.map((s) => s.version), project.currentVersion) + 1;
  const now = new Date().toISOString();

  const restoredSnap: AppSnapshot = {
    id: uid("snap"),
    version: nextVersion,
    label: `v${nextVersion} 恢复自 v${targetVersion}`,
    prompt: `恢复至历史版本 v${targetVersion}`,
    createdAt: now,
    files: JSON.parse(JSON.stringify(target.files)),
    restoredFromVersion: targetVersion,
  };

  return {
    ...project,
    updatedAt: now,
    currentVersion: nextVersion,
    snapshots: [...project.snapshots, restoredSnap],
    messages: [
      ...project.messages,
      {
        id: uid("msg"),
        role: "assistant",
        content: `已将项目恢复至 **v${targetVersion}** 的内容，并创建新快照 **v${nextVersion}**（原历史版本全部保留）。`,
        timestamp: now,
        snapshotVersion: nextVersion,
      },
    ],
  };
}
