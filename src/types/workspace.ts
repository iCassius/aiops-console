export type AppTemplateKind =
  | "2048"
  | "tasks"
  | "pomodoro"
  | "markdown"
  | "generic";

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

export interface AppProject {
  id: string;
  name: string;
  kind: AppTemplateKind;
  description: string;
  updatedAt: string;
  currentVersion: number;
  snapshots: AppSnapshot[];
  messages: AppChatMessage[];
}

export interface WorkspaceState {
  projects: AppProject[];
  activeMode: "app" | "aiops";
  activeProjectId: string;
}
