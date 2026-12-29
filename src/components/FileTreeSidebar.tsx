import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileArchive, FileCode2, FolderOpen, Plus, Search } from 'lucide-react';
import { LaravelFile, LaravelLayer } from '../types/laravel';

interface FileTreeSidebarProps {
  files: LaravelFile[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
  onCreateNewFile: (path: string) => void;
}

const LAYER_ORDER: LaravelLayer[] = [
  LaravelLayer.ROUTES,
  LaravelLayer.CONTROLLERS,
  LaravelLayer.REQUESTS_MIDDLEWARE,
  LaravelLayer.MODELS,
  LaravelLayer.SERVICES_JOBS,
  LaravelLayer.MIGRATIONS,
  LaravelLayer.VIEWS,
  LaravelLayer.TESTS,
  LaravelLayer.CONFIG,
  LaravelLayer.ROOT,
  LaravelLayer.ASSETS_BINARY,
  LaravelLayer.DEPENDENCIES,
];

export const FileTreeSidebar: React.FC<FileTreeSidebarProps> = ({
  files,
  selectedPath,
  onSelectFile,
  onCreateNewFile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'changed'>('all');
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [collapsedLayers, setCollapsedLayers] = useState<Partial<Record<LaravelLayer, boolean>>>({});
  const [expandedAllLayers, setExpandedAllLayers] = useState<Partial<Record<LaravelLayer, boolean>>>({});

  const toggleLayer = (layer: LaravelLayer, currentlyCollapsed: boolean) => {
    setCollapsedLayers((prev) => ({ ...prev, [layer]: !currentlyCollapsed }));
  };

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((file) => {
      if (statusFilter === 'changed' && file.status === 'unchanged') {
        return false;
      }
      if (q && !file.path.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [files, searchQuery, statusFilter]);

  const groupedFiles = useMemo(() => {
    const groups = new Map<LaravelLayer, LaravelFile[]>();
    for (const layer of LAYER_ORDER) {
      groups.set(layer, []);
    }
    for (const file of filteredFiles) {
      const list = groups.get(file.layer) ?? [];
      list.push(file);
      groups.set(file.layer, list);
    }
    return Array.from(groups.entries()).filter(([, items]) => items.length > 0);
  }, [filteredFiles]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFilePath.trim().replace(/^\/+/, '');
    if (!cleaned) return;
    onCreateNewFile(cleaned);
    setNewFilePath('');
    setShowNewFileInput(false);
  };

  const changedCount = files.filter((f) => f.status !== 'unchanged').length;

  return (
    <aside
      aria-label="Laravel project files"
      className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-80 lg:max-h-none"
    >
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="relative">
          <label htmlFor="file-search-input" className="sr-only">
            Filter project files
          </label>
          <Search
            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="file-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter files..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All ({files.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('changed')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                statusFilter === 'changed'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Changed ({changedCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNewFileInput((prev) => !prev)}
            aria-label="Create new Laravel file"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New
          </button>
        </div>

        {showNewFileInput && (
          <form onSubmit={handleCreateSubmit} className="flex items-center gap-1.5 pt-1">
            <label htmlFor="new-file-path" className="sr-only">
              New file path
            </label>
            <input
              id="new-file-path"
              type="text"
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
              placeholder="app/Services/OrderService.php"
              className="flex-1 min-w-0 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded whitespace-nowrap shrink-0"
            >
              Add
            </button>
          </form>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-4">
        {groupedFiles.length === 0 ? (
          <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
            No matching files found.
          </p>
        ) : (
          groupedFiles.map(([layer, items]) => {
            const isSearching = searchQuery.trim().length > 0;
            const defaultCollapsed =
              !isSearching && layer === LaravelLayer.DEPENDENCIES && items.length > 25;
            const isCollapsed = isSearching
              ? false
              : (collapsedLayers[layer] ?? defaultCollapsed);
            const showAll = Boolean(expandedAllLayers[layer]) || isSearching;
            const visibleItems = showAll ? items : items.slice(0, 100);
            const hiddenCount = items.length - visibleItems.length;

            return (
              <div key={layer} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleLayer(layer, isCollapsed)}
                  aria-expanded={!isCollapsed}
                  className="w-full px-2 py-0.5 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                    <FolderOpen
                      className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{layer}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                    {items.length}
                  </span>
                </button>

                {!isCollapsed && (
                  <ul className="space-y-0.5">
                    {visibleItems.map((file) => {
                      const isSelected = file.path === selectedPath;
                      const segments = file.path.split('/');
                      const fileName = segments.pop() ?? file.path;
                      const dirHint = segments.join('/');

                      return (
                        <li key={file.path}>
                          <button
                            type="button"
                            onClick={() => onSelectFile(file.path)}
                            aria-label={`Open ${file.path}`}
                            className={`w-full text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 font-medium'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              {file.isBinary ? (
                                <FileArchive
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSelected
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                  aria-hidden="true"
                                />
                              ) : (
                                <FileCode2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSelected
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-mono truncate">{fileName}</p>
                                {dirHint && (
                                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                    {dirHint}
                                  </p>
                                )}
                              </div>
                            </div>

                            {file.status === 'modified' && (
                              <span
                                title="Modified"
                                className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400 shrink-0"
                              >
                                M
                              </span>
                            )}
                            {file.status === 'added' && (
                              <span
                                title="Added"
                                className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 shrink-0"
                              >
                                A
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                    {hiddenCount > 0 && (
                      <li>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAllLayers((prev) => ({ ...prev, [layer]: true }))
                          }
                          className="w-full text-left px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          Show {hiddenCount} more files...
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
