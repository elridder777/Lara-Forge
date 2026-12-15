import React, { useRef } from 'react';
import { Upload } from 'lucide-react';

export type WorkspaceTab = 'explorer' | 'audit' | 'diff' | 'export';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  hasProject: boolean;
  onUploadZip: (file: File) => void;
  pendingChangeCount: number;
  modifiedFileCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  hasProject,
  onUploadZip,
  pendingChangeCount,
  modifiedFileCount,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadZip(file);
      e.target.value = '';
    }
  };

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'explorer', label: 'Code Explorer' },
    { id: 'audit', label: 'Audit & Updates' },
    {
      id: 'diff',
      label:
        pendingChangeCount > 0
          ? `Diff Review (${pendingChangeCount})`
          : modifiedFileCount > 0
            ? `Diff Review (${modifiedFileCount})`
            : 'Diff Review',
    },
    { id: 'export', label: 'Export' },
  ];

  return (
    <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between gap-8 shrink-0">
      <a
        href="/"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('explorer');
        }}
        className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 rounded"
      >
        LaraForge
      </a>

      <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!hasProject}
              onClick={() => onSelectTab(item.id)}
              className={`text-sm font-medium py-1 border-b-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 rounded-t ${
                !hasProject
                  ? 'border-transparent text-slate-300 dark:text-slate-600 cursor-not-allowed'
                  : isActive
                    ? 'border-rose-600 text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload Laravel zip archive"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          Upload .zip
        </button>
      </div>
    </header>
  );
};
