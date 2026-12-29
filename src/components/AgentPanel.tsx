import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus2,
  Loader2,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  AgentApplyMode,
  AgentMessage,
  AgentToolStep,
  ProjectMetadata,
} from '../types/laravel';

interface AgentPanelProps {
  metadata: ProjectMetadata;
  messages: AgentMessage[];
  activeFilePath: string | null;
  applyMode: AgentApplyMode;
  onChangeApplyMode: (mode: AgentApplyMode) => void;
  isRunning: boolean;
  onSendMessage: (text: string) => void;
  onStopRun: () => void;
  onClearHistory: () => void;
  onRevertTurn: (messageId: string) => void;
  onOpenFile: (path: string) => void;
  onClose?: () => void;
}

const PHP_STARTER_PROMPTS = [
  'Fix all critical security issues across models and controllers.',
  'Add Laravel Sanctum token authentication with login, register, and logout.',
  'Extract inline validation into dedicated FormRequest classes.',
  'Write Pest / PHPUnit Feature tests covering existing endpoints.',
];

const RUST_STARTER_PROMPTS = [
  'Remove all .unwrap() and .expect() panics from controllers using Result propagation.',
  'Parameterize SQL queries and restrict wildcard CORS configuration.',
  'Add validator derive validation to incoming request payloads.',
  'Write async integration tests under tests/ for existing routes.',
];

function renderInlineCode(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-rose-300 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={idx}>
        {boldParts.map((bPart, bIdx) => {
          if (bPart.startsWith('**') && bPart.endsWith('**') && bPart.length > 4) {
            return (
              <strong key={bIdx} className="font-semibold text-slate-900 dark:text-slate-100">
                {bPart.slice(2, -2)}
              </strong>
            );
          }
          return bPart;
        })}
      </React.Fragment>
    );
  });
}

function renderMarkdownLite(text: string): React.ReactNode {
  const blocks: React.ReactNode[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  const pushPlainSegment = (segment: string) => {
    const lines = segment.split('\n');
    let listBuffer: string[] = [];

    const flushList = () => {
      if (listBuffer.length === 0) return;
      blocks.push(
        <ul
          key={`list-${keyCounter++}`}
          className="list-disc pl-5 space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
        >
          {listBuffer.map((item, idx) => (
            <li key={idx}>{renderInlineCode(item)}</li>
          ))}
        </ul>
      );
      listBuffer = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushList();
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        listBuffer.push(line.replace(/^[-*]\s+/, ''));
        continue;
      }
      flushList();
      if (/^#{1,3}\s+/.test(line)) {
        blocks.push(
          <p
            key={`h-${keyCounter++}`}
            className="text-xs font-semibold text-slate-900 dark:text-slate-100 pt-1"
          >
            {renderInlineCode(line.replace(/^#{1,3}\s+/, ''))}
          </p>
        );
      } else {
        blocks.push(
          <p
            key={`p-${keyCounter++}`}
            className="text-xs leading-relaxed text-slate-700 dark:text-slate-300"
          >
            {renderInlineCode(line)}
          </p>
        );
      }
    }
    flushList();
  };

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainSegment(text.slice(lastIndex, match.index));
    }
    blocks.push(
      <pre
        key={`code-${keyCounter++}`}
        className="p-2.5 rounded-md bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 font-mono text-[11px] leading-5 overflow-x-auto"
      >
        <code>{match[2].trimEnd()}</code>
      </pre>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    pushPlainSegment(text.slice(lastIndex));
  }

  return <div className="space-y-2">{blocks}</div>;
}

function getToolIcon(step: AgentToolStep) {
  if (step.status === 'running') {
    return <Loader2 className="w-3 h-3 animate-spin text-rose-500 shrink-0" aria-hidden="true" />;
  }
  switch (step.name) {
    case 'search_code':
    case 'list_files':
      return <Search className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />;
    case 'write_file':
      return <FilePlus2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />;
    case 'delete_file':
      return <Trash2 className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />;
    case 'suggest_commands':
      return <Terminal className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />;
    default:
      return <FileCode2 className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />;
  }
}

export const AgentPanel: React.FC<AgentPanelProps> = ({
  metadata,
  messages,
  activeFilePath,
  applyMode,
  onChangeApplyMode,
  isRunning,
  onSendMessage,
  onStopRun,
  onClearHistory,
  onRevertTurn,
  onOpenFile,
  onClose,
}) => {
  const [input, setInput] = useState('');
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const starterPrompts =
    metadata.stack === 'rust-laravel' ? RUST_STARTER_PROMPTS : PHP_STARTER_PROMPTS;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isRunning]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    onSendMessage(trimmed);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const toggleStepsExpanded = (msgId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  return (
    <aside
      aria-label="AI Builder agent"
      data-testid="agent-panel"
      className="w-full lg:w-[400px] xl:w-[440px] shrink-0 flex flex-col min-h-0 bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              AI Builder
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Agent apply mode"
            className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
          >
            <button
              type="button"
              onClick={() => onChangeApplyMode('auto')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap ${
                applyMode === 'auto'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Auto-apply
            </button>
            <button
              type="button"
              onClick={() => onChangeApplyMode('stage')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap ${
                applyMode === 'stage'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Stage
            </button>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              disabled={isRunning}
              onClick={onClearHistory}
              aria-label="Clear agent conversation"
              className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Builder panel"
              className="hidden lg:inline-flex p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Build alongside your open project
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                The agent can inspect every file in{' '}
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {metadata.projectName}
                </span>{' '}
                ({metadata.totalFiles} files, 0 skipped), search across code, create or edit files
                live, and suggest local commands.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Quick starts
              </p>
              <div className="space-y-1.5">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isRunning}
                    onClick={() => onSendMessage(prompt)}
                    className="w-full text-left px-3 py-2 text-xs leading-snug text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs leading-relaxed whitespace-pre-wrap">
                    {msg.text}
                  </div>
                </div>
              );
            }

            const steps = msg.steps ?? [];
            const changes = msg.changes ?? [];
            const commands = msg.commands ?? [];
            const isExpanded = expandedSteps[msg.id] ?? Boolean(msg.isStreaming);
            const canRevert =
              !msg.isStreaming &&
              !msg.reverted &&
              msg.revertSnapshots &&
              Object.keys(msg.revertSnapshots).length > 0;

            return (
              <div key={msg.id} className="space-y-2.5">
                {steps.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleStepsExpanded(msg.id)}
                      aria-expanded={isExpanded}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span className="flex items-center gap-1.5">
                        {msg.isStreaming ? (
                          <Loader2 className="w-3 h-3 animate-spin text-rose-500" aria-hidden="true" />
                        ) : isExpanded ? (
                          <ChevronDown className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span className="tabular-nums">
                          {msg.isStreaming
                            ? `Working (${steps.filter((s) => s.kind !== 'thought').length} actions)...`
                            : `${steps.filter((s) => s.kind !== 'thought').length} workspace actions`}
                        </span>
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="px-3 pb-2.5 space-y-1.5 border-t border-slate-200/70 dark:border-slate-800/80 pt-2">
                        {steps.map((step) =>
                          step.kind === 'thought' ? (
                            <p
                              key={step.id}
                              className="text-[11px] italic text-slate-500 dark:text-slate-400 leading-relaxed"
                            >
                              {step.label}
                            </p>
                          ) : (
                            <div
                              key={step.id}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="flex items-center gap-1.5 min-w-0 text-slate-700 dark:text-slate-300">
                                {getToolIcon(step)}
                                <span className="font-mono truncate">{step.label}</span>
                              </span>
                              {step.detail && (
                                <span className="text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                                  {step.detail}
                                </span>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                )}

                {msg.isStreaming && steps.length === 0 && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" aria-hidden="true" />
                    <span>Inspecting project workspace...</span>
                  </div>
                )}

                {msg.error && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{msg.error}</span>
                  </div>
                )}

                {msg.text && renderMarkdownLite(msg.text)}

                {changes.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {msg.reverted
                          ? `Reverted (${changes.length} files)`
                          : applyMode === 'stage' && !msg.revertSnapshots
                            ? `Staged (${changes.length} files)`
                            : `Updated (${changes.length} files)`}
                      </span>
                      {canRevert && (
                        <button
                          type="button"
                          onClick={() => onRevertTurn(msg.id)}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          Revert turn
                        </button>
                      )}
                    </div>

                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {changes.map((ch) => (
                        <li key={`${ch.action}-${ch.path}`}>
                          <button
                            type="button"
                            disabled={ch.action === 'delete'}
                            onClick={() => onOpenFile(ch.path)}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:cursor-default disabled:hover:bg-transparent"
                          >
                            <div className="min-w-0">
                              <p className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                                {ch.path}
                              </p>
                              <p className="text-slate-500 dark:text-slate-400 truncate">
                                {ch.summary}
                              </p>
                            </div>
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                ch.action === 'create'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : ch.action === 'delete'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {ch.action.toUpperCase()}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {commands.length > 0 && (
                  <div className="rounded-lg bg-slate-900 dark:bg-slate-950 border border-slate-800 p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Terminal className="w-3 h-3" aria-hidden="true" />
                      <span>Run locally</span>
                    </div>
                    {commands.map((cmd, idx) => (
                      <p key={idx} className="font-mono text-[11px] text-emerald-300 break-all">
                        $ {cmd}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 shrink-0"
      >
        {activeFilePath && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Focused:{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">{activeFilePath}</span>
          </p>
        )}

        <div className="flex items-end gap-2">
          <label htmlFor="agent-composer-input" className="sr-only">
            Ask AI Builder to update or add features
          </label>
          <textarea
            id="agent-composer-input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask AI Builder to inspect, fix, or build in ${metadata.projectName}...`}
            className="flex-1 min-w-0 p-2.5 text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-rose-500 resize-none"
          />

          {isRunning ? (
            <button
              type="button"
              onClick={onStopRun}
              aria-label="Stop AI Builder"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message to AI Builder"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
};
