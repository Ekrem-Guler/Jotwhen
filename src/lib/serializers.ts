import type {
  AILanguageMode,
  AIProviderName,
  BoardStage,
  NoteInputType,
  NoteMetadata,
  NoteRow,
  NoteStatus,
  ProjectRow,
  SpaceKind,
  SpaceRow,
} from "@/db/schema";

export interface ClientProject {
  id: string;
  name: string;
  description: string;
  color: string;
  position: number;
  isDefault: boolean;
}

export interface ClientSpace {
  id: string;
  name: string;
  kind: SpaceKind;
  description: string;
  icon: string;
  position: number;
  isSystem: boolean;
}

export interface ClientNote {
  id: string;
  projectId: string;
  parentId: string | null;
  spaceId: string;
  rawText: string;
  inputType: NoteInputType;
  status: NoteStatus;
  title: string;
  summary: string;
  metadata: NoteMetadata;
  suggestedSpace: string | null;
  providerUsed: string;
  usedByok: boolean;
  costUsd: number;
  remindAt: number | null;
  remindedAt: number | null;
  boardStage: BoardStage;
  sprintId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ClientSettings {
  mcpHiddenProjects: string[];
  engine: "api" | "claude" | "codex";
  installed: { claude:boolean; codex:boolean };
  userContext: string;
  activeProvider: AIProviderName;
  aiLanguage: AILanguageMode;
  preferByok: boolean;
  hasGeminiByok: boolean;
  maskedGeminiKey: string;
  hasOpenaiByok: boolean;
  maskedOpenaiKey: string;
  hasHfByok: boolean;
  maskedHfKey: string;
  hfModel: string;
  hasGroqByok: boolean;
  maskedGroqKey: string;
  groqModel: string;
  hasSystemKey: boolean;
  monthlySystemBudgetUsd: number;
  passwordProtectionEnabled: boolean;
}

export interface UsageStats {
  monthlySystemSpendUsd: number;
  monthlyByokSpendUsd: number;
  totalNotesCount: number;
  freeCreditsUsed: number;
  freeCreditsLimit: number;
  freeCreditsRemaining: number;
}

export function serializeProject(row: ProjectRow): ClientProject {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    position: row.position,
    isDefault: row.isDefault,
  };
}

export function serializeSpace(row: SpaceRow): ClientSpace {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    description: row.description,
    icon: row.icon,
    position: row.position,
    isSystem: row.isSystem,
  };
}

export function serializeNote(row: NoteRow): ClientNote {
  let metadata: NoteMetadata = {};
  try {
    metadata = JSON.parse(row.metadataJson || "{}") as NoteMetadata;
  } catch {
    metadata = {};
  }
  return {
    id: row.id,
    projectId: row.projectId || "default",
    parentId: row.parentId ?? null,
    spaceId: row.spaceId,
    rawText: row.rawText,
    inputType: row.inputType,
    status: row.status,
    title: row.title,
    summary: row.summary,
    metadata,
    suggestedSpace: row.suggestedSpace,
    providerUsed: row.providerUsed,
    usedByok: row.usedByok,
    costUsd: row.costUsd,
    remindAt: row.remindAt ?? null,
    remindedAt: row.remindedAt ?? null,
    boardStage:
      metadata.isCompleted && row.boardStage !== "done"
        ? "done"
        : (row.boardStage || "todo"),
    sprintId: row.sprintId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
