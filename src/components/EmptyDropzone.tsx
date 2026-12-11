import React, { useRef, useState } from 'react';
import { FileArchive, FolderSearch, GitCompare, ShieldAlert, Upload } from 'lucide-react';

interface EmptyDropzoneProps {
  onUploadZip: (file: File) => void;
  onLoadSample: () => void;
  isLoading: boolean;
  error: string | null;
}

export const EmptyDropzone: React.FC<EmptyDropzoneProps> = ({
  onUploadZip,
  onLoadSample,
  isLoading,
  error,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadZip(file);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 px-6 py-12">
      <div className="max-w-5xl mx-auto space-y-10">
        <div className="max-w-2xl space-y-3">
          <h1
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900"
            style={{ textWrap: 'balance' }}
          >
            Inspect, upgrade, and extend zipped Laravel codebases
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Upload a compressed Laravel project archive to map routes, models, controllers, and
            migrations. Run automated security and upgrade audits, generate new features with diff
            review, and export the updated project as a clean zip.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-4 rounded-lg border border-rose-200 bg-rose-50 text-sm text-rose-800 flex items-start gap-3"
          >
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to load archive</p>
              <p className="mt-0.5 text-rose-700">{error}</p>
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-10 bg-white transition-colors ${
            isDragging ? 'border-rose-500 bg-rose-50/40' : 'border-slate-300'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadZip(file);
                e.target.value = '';
              }
            }}
            className="hidden"
            aria-label="Choose a Laravel zip file"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                <FileArchive className="w-6 h-6 text-slate-700" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Drop your Laravel .zip archive here
                </h2>
                <p className="text-sm text-slate-600">
                  Reads PHP, Blade, JSON, SQL, and env files directly. Automatically skips{' '}
                  <span className="font-mono text-xs text-slate-700">vendor/</span> and{' '}
                  <span className="font-mono text-xs text-slate-700">node_modules/</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                {isLoading ? 'Reading archive...' : 'Select Laravel .zip'}
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={onLoadSample}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
              >
                Load Sample Laravel Project
              </button>
            </div>
          </div>
        </div>

        <section aria-label="Workflow capabilities" className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900">
              <FolderSearch className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold">01. Archive & Layer Mapping</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Extracts Composer metadata, normalizes nested root folders, and indexes routes,
              controllers, models, migrations, and tests.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold">02. Security & Upgrade Audit</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Flags mass-assignment gaps, unparameterized queries, missing FormRequests, unbounded
              queries, and Laravel 11 upgrade targets.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900">
              <GitCompare className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold">03. Diff Review & Export</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Inspect line-by-line additions and edits before applying changes, edit files inline,
              and download a ready-to-run updated zip.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
};
