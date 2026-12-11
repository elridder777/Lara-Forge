import React, { useMemo, useState } from 'react';
import { Check, GitCompare, RotateCcw } from 'lucide-react';
import { LaravelFile, UpgradeProposal } from '../types/laravel';
import { computeLineDiff } from '../utils/laravelAnalyzer';

interface DiffReviewerProps {
  files: LaravelFile[];
  proposal: UpgradeProposal | null;
  onApplySingleProposalChange: (path: string) => void;
  onApplyAllProposal: () => void;
  onRevertAppliedFile: (path: string) => void;
  onGoToAudit: () => void;
}

export const DiffReviewer: React.FC<DiffReviewerProps> = ({
  files,
  proposal,
  onApplySingleProposalChange,
  onApplyAllProposal,
  onRevertAppliedFile,
  onGoToAudit,
}) => {
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);

  const items = useMemo(() => {
    const map = new Map<
      string,
      {
        path: string;
        source: 'staged' | 'applied';
        actionLabel: string;
        summary: string;
        oldContent: string;
        newContent: string;
      }
    >();

    for (const file of files) {
      if (file.status !== 'unchanged') {
        map.set(file.path, {
          path: file.path,
          source: 'applied',
          actionLabel: file.status === 'added' ? 'Added' : 'Modified',
          summary: 'Applied in working archive',
          oldContent: file.status === 'added' ? '' : file.originalContent,
          newContent: file.content,
        });
      }
    }

    if (proposal) {
      for (const change of proposal.changes) {
        const existing = files.find((f) => f.path === change.path);
        map.set(change.path, {
          path: change.path,
          source: 'staged',
          actionLabel: change.action === 'create' && !existing ? 'Staged Create' : 'Staged Update',
          summary: change.summary,
          oldContent: existing ? existing.content : '',
          newContent: change.content,
        });
      }
    }

    return Array.from(map.values());
  }, [files, proposal]);

  const activeItem = items.find((item) => item.path === selectedDiffPath) ?? items[0] ?? null;

  const diffLines = useMemo(() => {
    if (!activeItem) return [];
    return computeLineDiff(activeItem.oldContent, activeItem.newContent);
  }, [activeItem]);

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const line of diffLines) {
      if (line.type === 'add') added++;
      if (line.type === 'remove') removed++;
    }
    return { added, removed };
  }, [diffLines]);

  if (items.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-center bg-slate-50">
        <div className="max-w-md space-y-3">
          <GitCompare className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No file changes to review yet
          </h2>
          <p className="text-sm text-slate-600">
            Edit any file in Code Explorer or generate a feature upgrade in Audit & Updates to
            inspect line-by-line diffs here.
          </p>
          <button
            type="button"
            onClick={onGoToAudit}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
          >
            Go to Audit & Updates
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 bg-white">
      <div className="w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">Changed Files</h2>
            <p className="text-xs text-slate-500 tabular-nums">{items.length} pending or applied</p>
          </div>
          {proposal && proposal.changes.length > 0 && (
            <button
              type="button"
              onClick={onApplyAllProposal}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap shrink-0"
            >
              Apply All
            </button>
          )}
        </div>

        <ul className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {items.map((item) => {
            const isSelected = activeItem?.path === item.path;
            return (
              <li key={item.path}>
                <button
                  type="button"
                  onClick={() => setSelectedDiffPath(item.path)}
                  className={`w-full text-left px-4 py-3 space-y-1 transition-colors ${
                    isSelected ? 'bg-rose-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-slate-900 truncate">
                      {item.path}
                    </span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        item.source === 'staged'
                          ? 'text-emerald-700'
                          : item.actionLabel === 'Added'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {item.actionLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate">{item.summary}</p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {activeItem && (
        <div className="flex-1 flex flex-col min-w-0">
          <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-sm font-semibold text-slate-900 truncate">
                {activeItem.path}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                <span className="text-emerald-700">+{stats.added}</span>
                <span className="mx-1.5 text-slate-300">/</span>
                <span className="text-rose-700">-{stats.removed}</span>
                <span className="mx-2 text-slate-300">·</span>
                <span className="font-sans">{activeItem.summary}</span>
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeItem.source === 'staged' ? (
                <button
                  type="button"
                  onClick={() => onApplySingleProposalChange(activeItem.path)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Apply File
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onRevertAppliedFile(activeItem.path)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Revert File
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-auto font-mono text-xs leading-6 bg-white">
            {diffLines.map((line, index) => (
              <div
                key={index}
                className={`flex border-b border-slate-100/70 ${
                  line.type === 'add'
                    ? 'bg-emerald-50 text-emerald-950'
                    : line.type === 'remove'
                      ? 'bg-rose-50 text-rose-950'
                      : 'bg-white text-slate-800'
                }`}
              >
                <span className="w-12 px-2 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                  {line.oldLineNumber ?? ''}
                </span>
                <span className="w-12 px-2 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                  {line.newLineNumber ?? ''}
                </span>
                <span className="w-6 text-center select-none font-semibold shrink-0">
                  {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                </span>
                <pre className="px-2 whitespace-pre-wrap break-all flex-1">{line.content || ' '}</pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
