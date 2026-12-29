import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface ReleaseEntry {
  date: string;
  title: string;
  items: string[];
}

export const LAST_UPDATED_LABEL = 'Dec 29, 2026';

export const RELEASE_NOTES: ReleaseEntry[] = [
  {
    date: 'Dec 29, 2026',
    title: 'Zero-Skip Import & Side-by-Side AI Builder',
    items: [
      'Preserves every file inside uploaded .zip archives (including vendor/, node_modules/, target/, lockfiles, dotfiles, custom extensions, and binary assets) with image/binary previews and lossless roundtrip export.',
      'Added a docked AI Builder agent that works alongside your open project—searching, reading, creating, updating, and deleting files live with Auto-apply/Stage modes and one-click turn revert.',
      'Static security audits automatically skip third-party/build folders so preserved dependencies never create false-positive noise.',
    ],
  },
  {
    date: 'Dec 29, 2026',
    title: 'Laravel for Rust Support',
    items: [
      'Added full zip parsing for Laravel-style Rust projects (Loco.rs, Axum, Actix Web, Rocket, and hybrid PHP + Rust archives), automatically skipping target/ and reading Cargo.toml metadata.',
      'Added Rust-specific static security and architecture audits covering .unwrap()/.expect() panics, format!() SQL interpolation, wildcard CORS, validator/tracing setup, and SeaORM migrations.',
      'Added live syntax coloring for Rust (.rs), TOML (Cargo.toml), and Tera (.tera) files plus a built-in sample Loco.rs project.',
    ],
  },
  {
    date: 'Dec 29, 2026',
    title: 'Copyright Footer & Updates Log',
    items: [
      'Added a persistent footer displaying the automatic copyright year and last updated date.',
      'Added this release notes panel so you can review recent changes directly from any view.',
    ],
  },
  {
    date: 'Dec 14, 2026',
    title: 'Dark Theme & Syntax-Colored Editor',
    items: [
      'Added a Light Mode / Dark Mode toggle with saved preference across sessions.',
      'Added live syntax coloring for PHP, Laravel classes, variables, strings, numbers, comments, Blade, JSON, and .env files in both View and Edit modes.',
    ],
  },
  {
    date: 'Dec 10, 2026',
    title: 'Initial LaraForge Release',
    items: [
      'Added Laravel .zip upload, path normalization, layer classification, and a built-in sample Laravel commerce project.',
      'Added automated security and architecture audits, AI-assisted feature upgrades, line-by-line diff review, and updated .zip export.',
    ],
  },
];

interface UpdatesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UpdatesModal: React.FC<UpdatesModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 dark:bg-slate-950/75"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="updates-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2
              id="updates-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Product Updates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Last updated {LAST_UPDATED_LABEL}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close updates dialog"
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {RELEASE_NOTES.map((entry) => (
            <section key={`${entry.date}-${entry.title}`} className="px-6 py-4 space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {entry.title}
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {entry.date}
                </span>
              </div>
              <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-400 list-disc pl-5 leading-relaxed">
                {entry.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
