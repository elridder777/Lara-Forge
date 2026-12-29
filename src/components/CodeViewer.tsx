import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Download, Edit3, FileArchive, GitCompare, RotateCcw, Save, Send } from 'lucide-react';
import { LaravelFile } from '../types/laravel';
import { computeLineDiff } from '../utils/laravelAnalyzer';
import { TokenKind, tokenizeCodeLines } from '../utils/syntaxHighlight';
import { formatFileSize } from '../utils/agentState';
import { uint8ArrayToBase64 } from '../utils/laravelParser';

interface CodeViewerProps {
  file: LaravelFile | null;
  onSaveFileContent: (path: string, newContent: string) => void;
  onRevertFile: (path: string) => void;
  onRunTargetedUpgrade: (filePath: string, instruction: string) => Promise<void>;
  isUpgrading: boolean;
}

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-800 dark:text-slate-200',
  keyword: 'text-indigo-700 dark:text-indigo-400',
  string: 'text-emerald-700 dark:text-emerald-400',
  variable: 'text-sky-700 dark:text-sky-300',
  type: 'text-amber-700 dark:text-amber-300',
  comment: 'text-slate-400 dark:text-slate-500',
  tag: 'text-rose-600 dark:text-rose-400',
  number: 'text-purple-700 dark:text-purple-300',
};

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

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (file) {
      setDraft(file.content);
      setMode((prev) => (prev === 'diff' && file.status === 'unchanged' ? 'view' : prev));
    }
  }, [file]);

  const activeContent = mode === 'edit' ? draft : (file?.content ?? '');
  const tokenizedLines = useMemo(() => {
    if (!file) return [];
    return tokenizeCodeLines(activeContent, file.path);
  }, [activeContent, file]);

  if (!file) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-center bg-slate-50 dark:bg-slate-950">
        <div className="max-w-sm space-y-2">
          <Code2 className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Select a file to inspect
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose any route, controller, model, migration, or config file from the sidebar tree.
          </p>
        </div>
      </div>
    );
  }

  if (file.isBinary) {
    const isImage = Boolean(file.mimeType?.startsWith('image/'));
    const dataUrl =
      isImage && file.binaryData && file.size < 8 * 1024 * 1024
        ? `data:${file.mimeType};base64,${uint8ArrayToBase64(file.binaryData)}`
        : null;

    const handleDownloadBinary = () => {
      if (!file.binaryData) return;
      const copy = new Uint8Array(file.binaryData.byteLength);
      copy.set(file.binaryData);
      const blob = new Blob([copy], {
        type: file.mimeType ?? 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.path.split('/').pop() ?? 'file.bin';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    return (
      <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-950">
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900">
          <div className="min-w-0 space-y-0.5">
            <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {file.path}
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{file.layer}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{file.mimeType ?? 'application/octet-stream'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatFileSize(file.size)}</span>
            </div>
          </div>
          {file.binaryData && (
            <button
              type="button"
              onClick={handleDownloadBinary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download File
            </button>
          )}
        </div>
        <div className="flex-1 overflow-auto p-8 flex items-center justify-center bg-slate-50 dark:bg-slate-950">
          <div className="max-w-lg w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
            {dataUrl ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-4 flex items-center justify-center">
                <img
                  src={dataUrl}
                  alt={file.path}
                  className="max-h-72 max-w-full object-contain rounded"
                />
              </div>
            ) : (
              <FileArchive className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Binary file preserved in archive
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                This file ({formatFileSize(file.size)}) is kept byte-for-byte and will be included
                when you export the updated zip archive.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const lines = file.content.split('\n');
  const draftLines = draft.split('\n');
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

  const handleEditorScroll = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (preRef.current) {
      preRef.current.scrollTop = textarea.scrollTop;
      preRef.current.scrollLeft = textarea.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = textarea.scrollTop;
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${draft.slice(0, start)}    ${draft.slice(end)}`;
      setDraft(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-950">
      <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900">
        <div className="min-w-0 space-y-0.5">
          <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {file.path}
          </p>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                      ? 'font-medium text-emerald-700 dark:text-emerald-400'
                      : 'font-medium text-amber-700 dark:text-amber-400'
                  }
                >
                  {file.status === 'added' ? 'Added' : 'Modified'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setMode('view')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                mode === 'view'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                mode === 'edit'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              Edit
            </button>
            {file.status !== 'unchanged' && (
              <button
                type="button"
                onClick={() => setMode('diff')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  mode === 'diff'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed rounded-md whitespace-nowrap shrink-0"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Revert
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-slate-50 dark:bg-slate-950">
        {mode === 'edit' ? (
          <div className="h-full p-4 flex flex-col">
            <div className="flex-1 min-h-[420px] flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden focus-within:border-rose-500 dark:focus-within:border-rose-500">
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-12 py-4 pr-3 text-right select-none font-mono text-xs leading-6 text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 overflow-hidden shrink-0 tabular-nums"
              >
                {draftLines.map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>

              <div className="relative flex-1 min-w-0 overflow-hidden">
                <pre
                  ref={preRef}
                  aria-hidden="true"
                  data-testid="syntax-edit-overlay"
                  className="pointer-events-none absolute inset-0 m-0 p-4 font-mono text-xs leading-6 whitespace-pre overflow-hidden select-none"
                  style={{ tabSize: 4 }}
                >
                  {tokenizedLines.map((lineTokens, lineIdx) => (
                    <div key={lineIdx} className="min-h-6">
                      {lineTokens.map((token, tokenIdx) => (
                        <span key={tokenIdx} className={TOKEN_CLASSES[token.kind]}>
                          {token.text}
                        </span>
                      ))}
                      {lineTokens.length === 1 && lineTokens[0].text === '' ? ' ' : null}
                    </div>
                  ))}
                </pre>

                <label htmlFor="code-editor-textarea" className="sr-only">
                  Edit {file.path}
                </label>
                <textarea
                  id="code-editor-textarea"
                  ref={textareaRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onScroll={handleEditorScroll}
                  onKeyDown={handleEditorKeyDown}
                  wrap="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  className="relative z-10 w-full h-full p-4 font-mono text-xs leading-6 whitespace-pre overflow-auto bg-transparent text-transparent caret-rose-600 dark:caret-rose-400 selection:bg-rose-500/20 dark:selection:bg-rose-400/25 resize-none focus:outline-none"
                  style={{ tabSize: 4 }}
                />
              </div>
            </div>
          </div>
        ) : mode === 'diff' ? (
          <div className="font-mono text-xs leading-6 bg-white dark:bg-slate-950">
            {diffLines.map((line, index) => (
              <div
                key={`${index}-${line.oldLineNumber ?? 'n'}-${line.newLineNumber ?? 'n'}`}
                className={`flex border-b border-slate-100/70 dark:border-slate-900 ${
                  line.type === 'add'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200'
                    : line.type === 'remove'
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-950 dark:text-rose-200'
                      : 'bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200'
                }`}
              >
                <span className="w-12 px-2 text-right select-none text-slate-400 dark:text-slate-600 tabular-nums shrink-0 border-r border-slate-100 dark:border-slate-800">
                  {line.oldLineNumber ?? ''}
                </span>
                <span className="w-12 px-2 text-right select-none text-slate-400 dark:text-slate-600 tabular-nums shrink-0 border-r border-slate-100 dark:border-slate-800">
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
          <div className="font-mono text-xs leading-6 bg-white dark:bg-slate-950">
            {tokenizedLines.map((lineTokens, idx) => (
              <div key={idx} className="flex hover:bg-slate-50/80 dark:hover:bg-slate-900/60">
                <span className="w-14 px-3 text-right select-none text-slate-400 dark:text-slate-600 tabular-nums shrink-0 border-r border-slate-100 dark:border-slate-800">
                  {idx + 1}
                </span>
                <pre className="px-4 whitespace-pre-wrap break-all flex-1">
                  {lineTokens.map((token, tokenIdx) => (
                    <span key={tokenIdx} className={TOKEN_CLASSES[token.kind]}>
                      {token.text}
                    </span>
                  ))}
                  {lineTokens.length === 1 && lineTokens[0].text === '' ? ' ' : null}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={handleTargetedSubmit}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3"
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
          className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
        />
        <button
          type="submit"
          disabled={!quickPrompt.trim() || isUpgrading}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed rounded-lg whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          {isUpgrading ? 'Generating...' : 'Generate Update'}
        </button>
      </form>
    </div>
  );
};
