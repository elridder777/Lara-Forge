import React from 'react';
import { Download, FileCheck2, Terminal } from 'lucide-react';
import { LaravelFile, ProjectMetadata } from '../types/laravel';

interface ExportViewProps {
  metadata: ProjectMetadata;
  files: LaravelFile[];
  artisanCommands: string[];
  isExporting: boolean;
  onDownloadZip: () => void;
  onOpenFile: (path: string) => void;
}

export const ExportView: React.FC<ExportViewProps> = ({
  metadata,
  files,
  artisanCommands,
  isExporting,
  onDownloadZip,
  onOpenFile,
}) => {
  const modifiedFiles = files.filter((f) => f.status === 'modified');
  const addedFiles = files.filter((f) => f.status === 'added');

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Export Updated Laravel Archive
            </h2>
            <p className="text-sm text-slate-600">
              Package all {files.length} source files from{' '}
              <span className="font-mono text-slate-800">{metadata.projectName}</span>{' '}
              into a clean zip ready for Composer install and Artisan commands.
            </p>
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={onDownloadZip}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {isExporting ? 'Packaging .zip...' : 'Download Updated .zip'}
          </button>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Export summary">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Total Exported Files</p>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {files.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Modified Files</p>
            <p className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-1">
              {modifiedFiles.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Newly Added Files</p>
            <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
              {addedFiles.length}
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Change Manifest
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {modifiedFiles.length + addedFiles.length} changed
            </span>
          </div>

          {modifiedFiles.length === 0 && addedFiles.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No files have been modified or added yet. You can still export the normalized archive.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {[...addedFiles, ...modifiedFiles].map((file) => (
                <li
                  key={file.path}
                  className="px-6 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onOpenFile(file.path)}
                    className="inline-flex items-center gap-2 font-mono text-slate-900 hover:text-rose-600 truncate"
                  >
                    <FileCheck2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{file.path}</span>
                  </button>
                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      file.status === 'added' ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {file.status === 'added' ? 'ADDED' : 'MODIFIED'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {artisanCommands.length > 0 && (
          <section className="bg-slate-900 text-slate-100 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <Terminal className="w-4 h-4" aria-hidden="true" />
              <span>Run After Extracting Updated Zip</span>
            </div>
            <div className="space-y-1 font-mono text-xs text-emerald-300">
              {artisanCommands.map((cmd, idx) => (
                <p key={idx}>$ {cmd}</p>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
