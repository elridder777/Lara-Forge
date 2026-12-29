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
}

export type ProjectStack = 'php-laravel' | 'rust-laravel' | 'hybrid';

export interface LaravelFile {
  path: string;
  content: string;
  originalContent: string;
  layer: LaravelLayer;
  status: 'unchanged' | 'modified' | 'added';
  size: number;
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
