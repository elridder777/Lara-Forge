import React, { useEffect, useState } from 'react';
import { Code2, Edit3, GitCompare, RotateCcw, Save, Send } from 'lucide-react';
import { LaravelFile } from '../types/laravel';
import { computeLineDiff } from '../utils/laravelAnalyzer';

interface CodeViewerProps {
  file: LaravelFile | null;
  onSaveFileContent: (path: string, newContent: string) => void;
  onRevertFile: (path: string) => void;
  onRunTargetedUpgrade: (filePath: string, instruction: string) => Promise<void>;
  isUpgrading: boolean;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({
  file,
  onSaveFileContent,
  onRevertFile,
  onRunTargetedUpgrade,
  isUpgrading,
}) => {
  const [mode, setMode] = useState<'view' | 'edit' | 'diff'>('view');
  const [draft, setDraft] = useState('');
  const [quickPrompt, setQuickPrompt] = useState('');

  useEffect(() => {
    if (file) {
      setDraft(file.content);
      setMode((prev) => (prev === 'diff' && file.status === 'unchanged' ? 'view' : prev));
    }
  }, [file]);

  if (!file) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-center bg-slate-50">
        <div className="max-w-sm space-y-2">
          <Code2 className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900">Select a file to inspect</h2>
          <p className="text-sm text-slate-600">
            Choose any route, controller, model, migration, or config file from the sidebar tree.
          </p>
        </div>
      </div>
    );
  }

  const lines = file.content.split('\n');
  const diffLines = file.status !== 'unchanged' ? computeLineDiff(file.originalContent, file.content) : [];
  const hasUnsavedDraft = mode === 'edit' && draft !== file.content;

  const handleSave = () => {
    onSaveFileContent(file.path, draft);
    setMode('view');
  };

  const handleTargetedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed || isUpgrading) return;
    await onRunTargetedUpgrade(file.path, trimmed);
    setQuickPrompt('');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-white">
      <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-white">
        <div className="min-w-0 space-y-0.5">
          <p className="font-mono text-sm font-semibold text-slate-900 truncate">{file.path}</p>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{file.layer}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{lines.length} lines</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{file.content.length} chars</span>
            {file.status !== 'unchanged' && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    file.status === 'added'
                      ? 'font-medium text-emerald-700'
                      : 'font-medium text-amber-700'
                  }
                >
                  {file.status === 'added' ? 'Added' : 'Modified'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setMode('view')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'view' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              View
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(file.content);
                setMode('edit');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              Edit
            </button>
            {file.status !== 'unchanged' && (
              <button
                type="button"
                onClick={() => setMode('diff')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'diff' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                Diff
              </button>
            )}
          </div>

          {mode === 'edit' && (
            <button
              type="button"
              disabled={!hasUnsavedDraft}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              Save File
            </button>
          )}

          {file.status === 'modified' && (
            <button
              type="button"
              onClick={() => onRevertFile(file.path)}
              aria-label={`Revert ${file.path}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Revert
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-slate-50">
        {mode === 'edit' ? (
          <div className="h-full p-4">
            <label htmlFor="code-editor-textarea" className="sr-only">
              Edit {file.path}
            </label>
            <textarea
              id="code-editor-textarea"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              className="w-full h-full min-h-[420px] p-4 font-mono text-xs leading-6 text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>
        ) : mode === 'diff' ? (
          <div className="font-mono text-xs leading-6 bg-white">
            {diffLines.map((line, index) => (
              <div
                key={`${index}-${line.oldLineNumber ?? 'n'}-${line.newLineNumber ?? 'n'}`}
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
        ) : (
          <div className="font-mono text-xs leading-6 bg-white">
            {lines.map((line, idx) => (
              <div key={idx} className="flex hover:bg-slate-50/80">
                <span className="w-14 px-3 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                  {idx + 1}
                </span>
                <pre className="px-4 whitespace-pre-wrap break-all flex-1 text-slate-800">
                  {line || ' '}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={handleTargetedSubmit}
        className="p-3 border-t border-slate-200 bg-white flex items-center gap-3"
      >
        <label htmlFor="targeted-file-prompt" className="sr-only">
          Request an update or feature for {file.path}
        </label>
        <input
          id="targeted-file-prompt"
          type="text"
          value={quickPrompt}
          onChange={(e) => setQuickPrompt(e.target.value)}
          placeholder={`Update or add features around ${file.path}...`}
          className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
        />
        <button
          type="submit"
          disabled={!quickPrompt.trim() || isUpgrading}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          {isUpgrading ? 'Generating...' : 'Generate Update'}
        </button>
      </form>
    </div>
  );
};
