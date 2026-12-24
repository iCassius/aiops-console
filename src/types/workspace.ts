import type { ChatMessage } from "@/types/cluster";

export type AppTemplateKind =
  | "2048"
  | "tasks"
  | "pomodoro"
  | "markdown"
  | "generic";

export type ProjectKind = AppTemplateKind | "cluster-ops";

export interface AppFiles {
  "index.html": string;
  "styles.css": string;
  "app.js": string;
}

export interface AppSnapshot {
  id: string;
  version: number;
  label: string;
  prompt: string;
  createdAt: string;
  files: AppFiles;
  restoredFromVersion?: number;
}

export interface AppChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  snapshotVersion?: number;
}

export interface ProjectThread {
  id: string;
  title: string;
  updatedAt: string;
  /** 应用类项目的子会话消息 */
  appMessages?: AppChatMessage[];
  /** 集群运维类项目的子会话消息 */
  opsMessages?: ChatMessage[];
}

export interface WorkspaceProject {
  id: string;
  name: string;
  kind: ProjectKind;
  description: string;
  updatedAt: string;
  /** 仅应用类项目拥有版本快照 */
  currentVersion?: number;
  snapshots?: AppSnapshot[];
  /** 项目下的多个子会话 */
  threads: ProjectThread[];
}

export interface WorkspaceState {
  projects: WorkspaceProject[];
  activeProjectId: string;
  activeThreadId: string;
}
