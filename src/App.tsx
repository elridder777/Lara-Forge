import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  AuditCategory,
  AuditFinding,
  AuditSeverity,
  LaravelFile,
  ProjectMetadata,
  UpgradeProposal,
} from './types/laravel';
import {
  classifyLaravelLayer,
  exportLaravelZipBlob,
  extractProjectMetadata,
  parseLaravelZipBuffer,
} from './utils/laravelParser';
import { analyzeLaravelProject } from './utils/laravelAnalyzer';
import { createSampleLaravelZipBytes } from './utils/sampleLaravelProject';
import { createSampleRustZipBytes } from './utils/sampleRustProject';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { FileTreeSidebar } from './components/FileTreeSidebar';
import { CodeViewer } from './components/CodeViewer';
import { AuditAndUpgradePanel } from './components/AuditAndUpgradePanel';
import { DiffReviewer } from './components/DiffReviewer';
import { ExportView } from './components/ExportView';
import { ThemeMode, ThemeToggle } from './components/ThemeToggle';
import { LAST_UPDATED_LABEL, UpdatesModal } from './components/UpdatesModal';

function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  try {
    const saved = localStorage.getItem('laraforge-theme');
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [files, setFiles] = useState<LaravelFile[]>([]);
  const [rawMetadata, setRawMetadata] = useState<ProjectMetadata | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('explorer');

  const [isParsingZip, setIsParsingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const [isUpgrading, setIsUpgrading] = useState(false);
  const [isDeepAuditing, setIsDeepAuditing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [aiFindings, setAiFindings] = useState<AuditFinding[]>([]);
  const [architectureSummary, setArchitectureSummary] = useState<string | null>(null);
  const [proposal, setProposal] = useState<UpgradeProposal | null>(null);
  const [appliedCommands, setAppliedCommands] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [isUpdatesOpen, setIsUpdatesOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('laraforge-theme', theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const hasProject = files.length > 0 && rawMetadata !== null;

  const metadata = useMemo(() => {
    if (!rawMetadata) return null;
    return extractProjectMetadata(files, rawMetadata.skippedEntries);
  }, [files, rawMetadata]);

  const staticFindings = useMemo(() => {
    if (!metadata || files.length === 0) return [];
    return analyzeLaravelProject(files, metadata);
  }, [files, metadata]);

  const combinedFindings = useMemo(() => {
    return [...staticFindings, ...aiFindings];
  }, [staticFindings, aiFindings]);

  const selectedFile = useMemo(
    () => files.find((f) => f.path === selectedPath) ?? null,
    [files, selectedPath]
  );

  const modifiedFileCount = useMemo(
    () => files.filter((f) => f.status !== 'unchanged').length,
    [files]
  );

  const loadArchiveBytes = useCallback(async (bytes: ArrayBuffer | Uint8Array) => {
    setIsParsingZip(true);
    setZipError(null);
    setApiError(null);
    setAiFindings([]);
    setArchitectureSummary(null);
    setProposal(null);
    setAppliedCommands([]);

    try {
      const parsed = await parseLaravelZipBuffer(bytes);
      if (parsed.files.length === 0) {
        setZipError(
          'No readable Laravel or Rust source files were found inside this archive (only vendor/target/binary files were present).'
        );
        setFiles([]);
        setRawMetadata(null);
        return;
      }

      setFiles(parsed.files);
      setRawMetadata(parsed.metadata);

      const defaultFile =
        parsed.files.find((f) => f.path === 'routes/api.php') ??
        parsed.files.find((f) => f.path === 'src/controllers/orders.rs') ??
        parsed.files.find((f) => f.path === 'src/app.rs') ??
        parsed.files.find((f) => f.path === 'composer.json') ??
        parsed.files.find((f) => f.path === 'Cargo.toml') ??
        parsed.files[0];
      setSelectedPath(defaultFile?.path ?? null);
      setActiveTab('audit');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'The uploaded file is not a valid .zip archive.';
      setZipError(message);
    } finally {
      setIsParsingZip(false);
    }
  }, []);

  const handleUploadZip = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      await loadArchiveBytes(buffer);
    },
    [loadArchiveBytes]
  );

  const handleLoadSample = useCallback(async () => {
    const sampleBytes = await createSampleLaravelZipBytes();
    await loadArchiveBytes(sampleBytes);
  }, [loadArchiveBytes]);

  const handleLoadRustSample = useCallback(async () => {
    const sampleBytes = await createSampleRustZipBytes();
    await loadArchiveBytes(sampleBytes);
  }, [loadArchiveBytes]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === 'rust') {
      void handleLoadRustSample();
    } else if (params.get('autostart') === '1') {
      void handleLoadSample();
    }
  }, [handleLoadSample, handleLoadRustSample]);

  const handleSaveFileContent = (path: string, newContent: string) => {
    setFiles((prev) =>
      prev.map((file) => {
        if (file.path !== path) return file;
        const nextStatus =
          file.status === 'added'
            ? 'added'
            : newContent === file.originalContent
              ? 'unchanged'
              : 'modified';
        return {
          ...file,
          content: newContent,
          status: nextStatus,
          size: newContent.length,
        };
      })
    );
  };

  const handleRevertFile = (path: string) => {
    setFiles((prev) =>
      prev
        .filter((file) => !(file.path === path && file.status === 'added'))
        .map((file) => {
          if (file.path !== path) return file;
          return {
            ...file,
            content: file.originalContent,
            status: 'unchanged',
            size: file.originalContent.length,
          };
        })
    );
  };

  const handleCreateNewFile = (rawPath: string) => {
    const cleanPath = rawPath.replace(/^\/+/, '');
    if (!cleanPath) return;

    const existing = files.find((f) => f.path === cleanPath);
    if (existing) {
      setSelectedPath(existing.path);
      setActiveTab('explorer');
      return;
    }

    const template = cleanPath.endsWith('.php') ? "<?php\n\nnamespace App;\n\n" : '';
    const newFile: LaravelFile = {
      path: cleanPath,
      content: template,
      originalContent: '',
      layer: classifyLaravelLayer(cleanPath),
      status: 'added',
      size: template.length,
    };

    setFiles((prev) => [...prev, newFile].sort((a, b) => a.path.localeCompare(b.path)));
    setSelectedPath(cleanPath);
    setActiveTab('explorer');
  };

  const handleRunUpgrade = async (instruction: string, targetPaths: string[] = []) => {
    if (!metadata) return;
    setIsUpgrading(true);
    setApiError(null);

    try {
      const response = await fetch('/api/laravel/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: metadata.projectName,
          stack: metadata.stack,
          frameworkLabel: metadata.frameworkLabel,
          laravelVersion: metadata.laravelVersion,
          phpVersion: metadata.phpVersion,
          instruction,
          targetPaths,
          files: files.map((f) => ({ path: f.path, content: f.content })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Server error (${response.status})`);
      }

      setProposal(data as UpgradeProposal);
      setActiveTab('audit');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate updates.';
      setApiError(message);
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleRunDeepAudit = async () => {
    if (!metadata) return;
    setIsDeepAuditing(true);
    setApiError(null);

    try {
      const response = await fetch('/api/laravel/deep-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: metadata.projectName,
          stack: metadata.stack,
          frameworkLabel: metadata.frameworkLabel,
          laravelVersion: metadata.laravelVersion,
          phpVersion: metadata.phpVersion,
          files: files.map((f) => ({ path: f.path, content: f.content })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Server error (${response.status})`);
      }

      setArchitectureSummary(data.architectureSummary ?? null);
      const mapped: AuditFinding[] = Array.isArray(data.recommendations)
        ? data.recommendations.map(
            (
              rec: {
                title: string;
                severity: string;
                category: string;
                filePath: string;
                description: string;
                suggestedPrompt: string;
              },
              idx: number
            ) => ({
              id: `ai-rec-${idx}-${rec.filePath}`,
              title: rec.title,
              severity:
                rec.severity === 'CRITICAL'
                  ? AuditSeverity.CRITICAL
                  : rec.severity === 'ENHANCEMENT'
                    ? AuditSeverity.ENHANCEMENT
                    : AuditSeverity.RECOMMENDED,
              category:
                (Object.values(AuditCategory).includes(rec.category as AuditCategory)
                  ? (rec.category as AuditCategory)
                  : AuditCategory.ARCHITECTURE),
              filePath: rec.filePath,
              description: rec.description,
              suggestedPrompt: rec.suggestedPrompt,
            })
          )
        : [];
      setAiFindings(mapped);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to run deep AI review.';
      setApiError(message);
    } finally {
      setIsDeepAuditing(false);
    }
  };

  const applyChangesToFiles = (changes: UpgradeProposal['changes']) => {
    setFiles((prev) => {
      const nextMap = new Map(prev.map((f) => [f.path, f]));
      for (const change of changes) {
        const cleanPath = change.path.replace(/^\/+/, '');
        const existing = nextMap.get(cleanPath);
        if (existing) {
          nextMap.set(cleanPath, {
            ...existing,
            content: change.content,
            status: existing.status === 'added' ? 'added' : 'modified',
            size: change.content.length,
          });
        } else {
          nextMap.set(cleanPath, {
            path: cleanPath,
            content: change.content,
            originalContent: '',
            layer: classifyLaravelLayer(cleanPath),
            status: 'added',
            size: change.content.length,
          });
        }
      }
      return Array.from(nextMap.values()).sort((a, b) => a.path.localeCompare(b.path));
    });
  };

  const handleApplyAllProposal = () => {
    if (!proposal) return;
    applyChangesToFiles(proposal.changes);
    if (proposal.artisanCommands.length > 0) {
      setAppliedCommands((prev) => Array.from(new Set([...prev, ...proposal.artisanCommands])));
    }
    if (proposal.changes[0]) {
      setSelectedPath(proposal.changes[0].path.replace(/^\/+/, ''));
    }
    setProposal(null);
  };

  const handleApplySingleProposalChange = (path: string) => {
    if (!proposal) return;
    const match = proposal.changes.find((c) => c.path === path);
    if (!match) return;
    applyChangesToFiles([match]);

    const remaining = proposal.changes.filter((c) => c.path !== path);
    if (remaining.length === 0) {
      if (proposal.artisanCommands.length > 0) {
        setAppliedCommands((prev) => Array.from(new Set([...prev, ...proposal.artisanCommands])));
      }
      setProposal(null);
    } else {
      setProposal({ ...proposal, changes: remaining });
    }
  };

  const handleDownloadZip = async () => {
    if (!metadata || files.length === 0) return;
    setIsExporting(true);
    try {
      const blob = await exportLaravelZipBlob(files);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = metadata.projectName.replace(/[^a-zA-Z0-9_-]+/g, '-');
      link.href = url;
      link.download = `${safeName}-updated.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasProject={hasProject}
        onUploadZip={handleUploadZip}
        pendingChangeCount={proposal?.changes.length ?? 0}
        modifiedFileCount={modifiedFileCount}
      />

      {!hasProject || !metadata ? (
        <EmptyDropzone
          onUploadZip={handleUploadZip}
          onLoadSample={handleLoadSample}
          onLoadRustSample={handleLoadRustSample}
          isLoading={isParsingZip}
          error={zipError}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0">
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {metadata.projectName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {metadata.frameworkLabel} {metadata.laravelVersion}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {metadata.stack === 'php-laravel'
                  ? `PHP ${metadata.phpVersion}`
                  : metadata.phpVersion}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{metadata.totalFiles} source files</span>
              {metadata.skippedEntries > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-500">
                    {metadata.skippedEntries} vendor/target/binary skipped
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle theme={theme} onToggleTheme={handleToggleTheme} />
              <button
                type="button"
                disabled={isExporting}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {isExporting ? 'Packaging...' : 'Download .zip'}
              </button>
            </div>
          </div>

          <div className="md:hidden px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-4 gap-1 shrink-0">
            {(
              [
                ['explorer', 'Files'],
                ['audit', 'Audit'],
                ['diff', 'Diff'],
                ['export', 'Export'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md text-center whitespace-nowrap ${
                  activeTab === id
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <main className="flex-1 flex flex-col lg:flex-row min-h-0">
            <div className={`${activeTab === 'explorer' ? 'block' : 'hidden'} lg:flex`}>
              <FileTreeSidebar
                files={files}
                selectedPath={selectedPath}
                onSelectFile={(path) => {
                  setSelectedPath(path);
                  setActiveTab('explorer');
                }}
                onCreateNewFile={handleCreateNewFile}
              />
            </div>

            {activeTab === 'explorer' && (
              <CodeViewer
                file={selectedFile}
                onSaveFileContent={handleSaveFileContent}
                onRevertFile={handleRevertFile}
                onRunTargetedUpgrade={async (filePath, prompt) => {
                  await handleRunUpgrade(prompt, [filePath]);
                }}
                isUpgrading={isUpgrading}
              />
            )}

            {activeTab === 'audit' && (
              <AuditAndUpgradePanel
                metadata={metadata}
                findings={combinedFindings}
                architectureSummary={architectureSummary}
                proposal={proposal}
                isUpgrading={isUpgrading}
                isDeepAuditing={isDeepAuditing}
                apiError={apiError}
                onRunUpgrade={handleRunUpgrade}
                onRunDeepAudit={handleRunDeepAudit}
                onApplyProposal={handleApplyAllProposal}
                onDiscardProposal={() => setProposal(null)}
                onReviewDiff={() => setActiveTab('diff')}
                onOpenFile={(path) => {
                  const found = files.find((f) => f.path === path);
                  if (found) {
                    setSelectedPath(found.path);
                    setActiveTab('explorer');
                  }
                }}
              />
            )}

            {activeTab === 'diff' && (
              <DiffReviewer
                files={files}
                proposal={proposal}
                onApplySingleProposalChange={handleApplySingleProposalChange}
                onApplyAllProposal={handleApplyAllProposal}
                onRevertAppliedFile={handleRevertFile}
                onGoToAudit={() => setActiveTab('audit')}
              />
            )}

            {activeTab === 'export' && (
              <ExportView
                metadata={metadata}
                files={files}
                artisanCommands={appliedCommands}
                isExporting={isExporting}
                onDownloadZip={handleDownloadZip}
                onOpenFile={(path) => {
                  setSelectedPath(path);
                  setActiveTab('explorer');
                }}
              />
            )}
          </main>
        </div>
      )}

      <footer className="px-6 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span>© {new Date().getFullYear()} LaraForge. All rights reserved.</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span className="tabular-nums">Updated {LAST_UPDATED_LABEL}</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
            Laravel codebase inspector &amp; feature upgrader
          </span>
          <button
            type="button"
            onClick={() => setIsUpdatesOpen(true)}
            className="font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 rounded"
          >
            Updates
          </button>
        </div>
      </footer>

      <UpdatesModal isOpen={isUpdatesOpen} onClose={() => setIsUpdatesOpen(false)} />
    </div>
  );
}
