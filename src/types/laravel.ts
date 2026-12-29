export enum AuditSeverity {
  CRITICAL = 'CRITICAL',
  RECOMMENDED = 'RECOMMENDED',
  ENHANCEMENT = 'ENHANCEMENT',
}

export enum AuditCategory {
  SECURITY = 'SECURITY',
  ARCHITECTURE = 'ARCHITECTURE',
  PERFORMANCE = 'PERFORMANCE',
  UPGRADE = 'UPGRADE',
  TESTING = 'TESTING',
}

export enum LaravelLayer {
  ROUTES = 'Routes',
  CONTROLLERS = 'Controllers',
  MODELS = 'Models',
  MIGRATIONS = 'Migrations',
  REQUESTS_MIDDLEWARE = 'Requests & Middleware',
  SERVICES_JOBS = 'Services & Jobs',
  VIEWS = 'Views',
  TESTS = 'Tests',
  CONFIG = 'Config',
  ROOT = 'Root & Manifest',
  ASSETS_BINARY = 'Assets & Binary',
  DEPENDENCIES = 'Dependencies & Cache',
}

export type ProjectStack = 'php-laravel' | 'rust-laravel' | 'hybrid';

export interface LaravelFile {
  path: string;
  content: string;
  originalContent: string;
  layer: LaravelLayer;
  status: 'unchanged' | 'modified' | 'added';
  size: number;
  isBinary?: boolean;
  mimeType?: string;
  binaryData?: Uint8Array;
  originalBinaryData?: Uint8Array;
}

export interface ProjectMetadata {
  projectName: string;
  stack: ProjectStack;
  frameworkLabel: string;
  runtimeLabel: string;
  laravelVersion: string;
  phpVersion: string;
  packages: string[];
  totalFiles: number;
  skippedEntries: number;
  binaryFiles: number;
  dependencyFiles: number;
  counts: {
    routes: number;
    controllers: number;
    models: number;
    migrations: number;
    tests: number;
    views: number;
  };
}

export interface AuditFinding {
  id: string;
  title: string;
  severity: AuditSeverity;
  category: AuditCategory;
  filePath: string;
  description: string;
  suggestedPrompt: string;
}

export interface ProposedFileChange {
  path: string;
  action: 'create' | 'update';
  summary: string;
  content: string;
}

export interface UpgradeProposal {
  summary: string;
  highlights: string[];
  changes: ProposedFileChange[];
  artisanCommands: string[];
}

export interface DiffLine {
  type: 'context' | 'add' | 'remove';
  content: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
}

export interface ParsedLaravelArchive {
  files: LaravelFile[];
  metadata: ProjectMetadata;
}

export type AgentApplyMode = 'auto' | 'stage';

export interface AgentToolStep {
  id: string;
  kind: 'thought' | 'tool_call' | 'tool_result';
  name?: string;
  label: string;
  detail?: string;
  status?: 'running' | 'done';
}

export interface AgentFileEvent {
  path: string;
  action: 'create' | 'update' | 'delete';
  summary: string;
  content?: string;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  steps?: AgentToolStep[];
  changes?: AgentFileEvent[];
  commands?: string[];
  error?: string;
  isStreaming?: boolean;
  reverted?: boolean;
  revertSnapshots?: Record<string, LaravelFile | null>;
}
