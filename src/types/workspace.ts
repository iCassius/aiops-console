import type { ChatMessage } from "@/types/cluster";

export type AppTemplateKind =
  | "2048"
  | "tasks"
  | "pomodoro"
  | "markdown"
  | "generic";

export type ProjectKind = AppTemplateKind | "cluster-ops";

/** 项目来源标记：live=真实模型现场生成, sample=预置示例, simulated=前端模拟演示 */
export type ProjectOrigin = "live" | "sample" | "simulated";

export type AppFiles = Record<string, string>;

export interface AppSnapshot {
  id: string;
  version: number;
  label: string;
  prompt: string;
  createdAt: string;
  files: AppFiles;
  restoredFromVersion?: number;
  engine?: "live" | "sample";
  model?: string;
  latencyMs?: number;
  totalTokens?: number;
}

export interface AppChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  snapshotVersion?: number;
  engine?: "live" | "sample" | "error";
  model?: string;
  latencyMs?: number;
  totalTokens?: number;
}

export interface ProjectThread {
  id: string;
  title: string;
  updatedAt: string;
  appMessages?: AppChatMessage[];
  opsMessages?: ChatMessage[];
}

export interface WorkspaceProject {
  id: string;
  name: string;
  kind: ProjectKind;
  origin: ProjectOrigin;
  description: string;
  updatedAt: string;
  currentVersion?: number;
  snapshots?: AppSnapshot[];
  threads: ProjectThread[];
}

export interface WorkspaceState {
  projects: WorkspaceProject[];
  activeProjectId: string;
  activeThreadId: string;
}
