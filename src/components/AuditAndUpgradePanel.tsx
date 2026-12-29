import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  ShieldAlert,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  AuditFinding,
  AuditSeverity,
  ProjectMetadata,
  UpgradeProposal,
} from '../types/laravel';

interface AuditAndUpgradePanelProps {
  metadata: ProjectMetadata;
  findings: AuditFinding[];
  architectureSummary: string | null;
  proposal: UpgradeProposal | null;
  isUpgrading: boolean;
  isDeepAuditing: boolean;
  apiError: string | null;
  onRunUpgrade: (instruction: string, targetPaths?: string[]) => Promise<void>;
  onRunDeepAudit: () => Promise<void>;
  onApplyProposal: () => void;
  onDiscardProposal: () => void;
  onReviewDiff: () => void;
  onOpenFile: (path: string) => void;
}

const PHP_FEATURE_PRESETS = [
  {
    label: 'Add Sanctum Auth',
    prompt:
      'Add Laravel Sanctum token authentication (AuthController with register, login, logout, me endpoints), update User model with HasApiTokens, and protect mutation endpoints in routes/api.php.',
  },
  {
    label: 'Extract FormRequests & Resources',
    prompt:
      'Extract all inline $request->validate() calls in controllers into dedicated app/Http/Requests/* FormRequest classes and wrap JSON responses in Laravel API Resources with pagination.',
  },
  {
    label: 'Fix Security & Eloquent Casts',
    prompt:
      'Fix all SQL injection risks by parameterizing raw queries, replace $guarded = [] with explicit $fillable arrays, add modern casts() methods on models, and secure .env.example defaults.',
  },
  {
    label: 'Add Feature Tests',
    prompt:
      'Generate PHPUnit / Pest Feature tests under tests/Feature/ covering CRUD endpoints, validation failures, and database assertions for the existing controllers and models.',
  },
];

const RUST_FEATURE_PRESETS = [
  {
    label: 'Remove unwrap() & Panics',
    prompt:
      'Replace all .unwrap() and .expect() calls in src/controllers/*.rs with proper Result error propagation and structured HTTP error responses.',
  },
  {
    label: 'Add Request Validation',
    prompt:
      'Add validator derive validation to incoming JSON request structs in src/controllers/*.rs and return clear 422 JSON errors on invalid input.',
  },
  {
    label: 'Parameterize SQL & CORS',
    prompt:
      'Replace format!() SQL string interpolation with bound parameterized queries and replace wildcard CORS origins with environment-driven allow-lists.',
  },
  {
    label: 'Add Async Integration Tests',
    prompt:
      'Create async Rust integration tests under tests/ covering happy paths, validation failures, and database assertions for the existing controllers.',
  },
];

export const AuditAndUpgradePanel: React.FC<AuditAndUpgradePanelProps> = ({
  metadata,
  findings,
  architectureSummary,
  proposal,
  isUpgrading,
  isDeepAuditing,
  apiError,
  onRunUpgrade,
  onRunDeepAudit,
  onApplyProposal,
  onDiscardProposal,
  onReviewDiff,
  onOpenFile,
}) => {
  const [instruction, setInstruction] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | AuditSeverity>('ALL');

  const isRust = metadata.stack === 'rust-laravel';
  const activePresets = isRust ? RUST_FEATURE_PRESETS : PHP_FEATURE_PRESETS;

  const filteredFindings = findings.filter((f) =>
    severityFilter === 'ALL' ? true : f.severity === severityFilter
  );

  const criticalCount = findings.filter((f) => f.severity === AuditSeverity.CRITICAL).length;
  const recommendedCount = findings.filter((f) => f.severity === AuditSeverity.RECOMMENDED).length;
  const enhancementCount = findings.filter((f) => f.severity === AuditSeverity.ENHANCEMENT).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() || isUpgrading) return;
    await onRunUpgrade(instruction.trim());
  };

  const renderSeverity = (severity: AuditSeverity) => {
    if (severity === AuditSeverity.CRITICAL) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Critical
        </span>
      );
    }
    if (severity === AuditSeverity.RECOMMENDED) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Recommended
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Enhancement
      </span>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4" aria-label="Codebase inventory">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Routes</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {metadata.counts.routes}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Controllers</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {metadata.counts.controllers}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Models</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {metadata.counts.models}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Migrations & Tests</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {metadata.counts.migrations} / {metadata.counts.tests}
            </p>
          </div>
        </section>

        {apiError && (
          <div
            role="alert"
            className="p-4 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-3"
          >
            <ShieldAlert
              className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Update generation failed</p>
              <p className="mt-0.5 text-rose-700 dark:text-rose-300">{apiError}</p>
            </div>
          </div>
        )}

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Add Features or Upgrade Codebase
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Describe new {metadata.frameworkLabel} features, refactors, or security fixes to
                generate complete files ready for diff review.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activePresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setInstruction(preset.prompt)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <label htmlFor="upgrade-instruction-input" className="sr-only">
              Describe update or new feature
            </label>
            <textarea
              id="upgrade-instruction-input"
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={
                isRust
                  ? 'Example: Remove .unwrap() panics in src/controllers/orders.rs, parameterize SQL queries, and add validator derive checks.'
                  : 'Example: Add a webhook notification service for paid orders, extract OrderStoreRequest, and add pagination to OrderController::index.'
              }
              className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
            />
            <div className="flex items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Changes are staged for diff inspection before modifying your archive.
              </p>
              <button
                type="submit"
                disabled={!instruction.trim() || isUpgrading}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed rounded-lg whitespace-nowrap shrink-0"
              >
                <Wrench className="w-4 h-4" aria-hidden="true" />
                {isUpgrading ? 'Generating Updates...' : 'Generate Updates'}
              </button>
            </div>
          </form>
        </section>

        {proposal && (
          <section
            aria-label="Staged upgrade proposal"
            className="bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Staged Proposal Ready ({proposal.changes.length} files)</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {proposal.summary}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onDiscardProposal}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300 dark:border-slate-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={onReviewDiff}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  Review Diff
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onApplyProposal}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  Apply All Changes
                </button>
              </div>
            </div>

            {proposal.highlights.length > 0 && (
              <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300 list-disc pl-5">
                {proposal.highlights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {proposal.changes.map((change) => (
                <div
                  key={change.path}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                      {change.path}
                    </span>
                    <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600 dark:text-slate-400">{change.summary}</span>
                  </div>
                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      change.action === 'create'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {change.action === 'create' ? 'CREATE' : 'UPDATE'}
                  </span>
                </div>
              ))}
            </div>

            {proposal.artisanCommands.length > 0 && (
              <div className="bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isRust
                      ? 'Recommended local Cargo / Loco commands'
                      : metadata.stack === 'hybrid'
                        ? 'Recommended local Artisan, Composer & Cargo commands'
                        : 'Recommended local Artisan / Composer commands'}
                  </span>
                </div>
                {proposal.artisanCommands.map((cmd, idx) => (
                  <p key={idx} className="font-mono text-xs text-emerald-300">
                    $ {cmd}
                  </p>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Automated {metadata.frameworkLabel} Audit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {criticalCount} critical · {recommendedCount} recommended · {enhancementCount}{' '}
                enhancements
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                {(
                  [
                    'ALL',
                    AuditSeverity.CRITICAL,
                    AuditSeverity.RECOMMENDED,
                    AuditSeverity.ENHANCEMENT,
                  ] as const
                ).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                      severityFilter === sev
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {sev === 'ALL'
                      ? 'All'
                      : sev === AuditSeverity.CRITICAL
                        ? 'Critical'
                        : sev === AuditSeverity.RECOMMENDED
                          ? 'Recommended'
                          : 'Enhancement'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={isDeepAuditing}
                onClick={onRunDeepAudit}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isDeepAuditing ? 'Analyzing...' : 'Run Deep AI Review'}
              </button>
            </div>
          </div>

          {architectureSummary && (
            <div className="px-6 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Architecture Overview:{' '}
              </span>
              {architectureSummary}
            </div>
          )}

          {filteredFindings.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No findings match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredFindings.map((finding) => (
                <div
                  key={finding.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      {renderSeverity(finding.severity)}
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">
                        {finding.category}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenFile(finding.filePath)}
                        className="font-mono text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-2 truncate"
                      >
                        {finding.filePath}
                      </button>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {finding.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {finding.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isUpgrading}
                    onClick={() => {
                      setInstruction(finding.suggestedPrompt);
                      onRunUpgrade(finding.suggestedPrompt, [finding.filePath]);
                    }}
                    aria-label={`Fix ${finding.title}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Fix with AI
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
