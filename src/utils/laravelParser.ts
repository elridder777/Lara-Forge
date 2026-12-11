import JSZip from 'jszip';
import {
  LaravelFile,
  LaravelLayer,
  ParsedLaravelArchive,
  ProjectMetadata,
} from '../types/laravel';

const IGNORED_DIRECTORIES = [
  'vendor/',
  'node_modules/',
  '.git/',
  '__MACOSX/',
  'storage/framework/',
  'storage/logs/',
  'bootstrap/cache/',
  '.idea/',
  '.vscode/',
];

const TEXT_EXTENSIONS = new Set([
  'php',
  'json',
  'js',
  'ts',
  'jsx',
  'tsx',
  'vue',
  'css',
  'scss',
  'html',
  'xml',
  'yml',
  'yaml',
  'md',
  'txt',
  'sql',
  'env',
  'example',
  'htaccess',
  'sh',
  'lock',
  'stub',
  'neon',
  'dist',
]);

const TEXT_FILENAMES = new Set([
  'artisan',
  'dockerfile',
  'makefile',
  '.env',
  '.env.example',
  '.env.testing',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  '.htaccess',
  'phpunit.xml',
  'composer.json',
  'package.json',
  'vite.config.js',
  'vite.config.ts',
]);

export function detectCommonRootPrefix(paths: string[]): string {
  const cleanPaths = paths
    .map((p) => p.replace(/^\/+/, ''))
    .filter((p) => p.length > 0 && !p.startsWith('__MACOSX/'));

  if (cleanPaths.length === 0) {
    return '';
  }

  const firstSegments = new Set(
    cleanPaths
      .filter((p) => p.includes('/'))
      .map((p) => p.slice(0, p.indexOf('/') + 1))
  );

  if (firstSegments.size !== 1) {
    return '';
  }

  const candidate = Array.from(firstSegments)[0];
  const allStartWithCandidate = cleanPaths.every((p) => p.startsWith(candidate));
  if (!allStartWithCandidate) {
    return '';
  }

  // Only strip if the prefix wraps a Laravel root indicator (like composer.json or artisan)
  // rather than being an actual top-level Laravel directory like "app/".
  const knownLaravelDirs = new Set([
    'app/',
    'bootstrap/',
    'config/',
    'database/',
    'public/',
    'resources/',
    'routes/',
    'storage/',
    'tests/',
    'vendor/',
  ]);

  if (knownLaravelDirs.has(candidate)) {
    return '';
  }

  return candidate;
}

export function normalizeZipPath(rawPath: string, commonRootPrefix: string): string {
  let normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (commonRootPrefix && normalized.startsWith(commonRootPrefix)) {
    normalized = normalized.slice(commonRootPrefix.length);
  }
  return normalized;
}

export function shouldSkipZipEntry(path: string): boolean {
  if (!path || path.endsWith('/')) {
    return true;
  }

  const lower = path.toLowerCase();
  const baseName = lower.split('/').pop() ?? '';

  if (baseName === '.ds_store' || baseName === 'thumbs.db') {
    return true;
  }

  if (IGNORED_DIRECTORIES.some((dir) => lower.startsWith(dir.toLowerCase()))) {
    return true;
  }

  // Skip oversized lockfiles from editor clutter while preserving composer.json
  if (baseName === 'composer.lock' || baseName === 'package-lock.json') {
    return true;
  }

  if (TEXT_FILENAMES.has(baseName) || baseName.startsWith('.env')) {
    return false;
  }

  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx === -1) {
    return true;
  }

  const ext = baseName.slice(dotIdx + 1);
  return !TEXT_EXTENSIONS.has(ext);
}

export function classifyLaravelLayer(path: string): LaravelLayer {
  const lower = path.toLowerCase();
  if (lower.startsWith('routes/')) return LaravelLayer.ROUTES;
  if (lower.startsWith('app/http/controllers/')) return LaravelLayer.CONTROLLERS;
  if (lower.startsWith('app/models/')) return LaravelLayer.MODELS;
  if (lower.startsWith('database/migrations/') || lower.startsWith('database/seeders/') || lower.startsWith('database/factories/')) {
    return LaravelLayer.MIGRATIONS;
  }
  if (
    lower.startsWith('app/http/requests/') ||
    lower.startsWith('app/http/middleware/') ||
    lower.startsWith('app/http/resources/') ||
    lower.startsWith('app/policies/')
  ) {
    return LaravelLayer.REQUESTS_MIDDLEWARE;
  }
  if (
    lower.startsWith('app/services/') ||
    lower.startsWith('app/actions/') ||
    lower.startsWith('app/jobs/') ||
    lower.startsWith('app/events/') ||
    lower.startsWith('app/listeners/') ||
    lower.startsWith('app/mail/') ||
    lower.startsWith('app/notifications/')
  ) {
    return LaravelLayer.SERVICES_JOBS;
  }
  if (lower.startsWith('resources/views/') || lower.endsWith('.blade.php')) {
    return LaravelLayer.VIEWS;
  }
  if (lower.startsWith('tests/')) return LaravelLayer.TESTS;
  if (lower.startsWith('config/') || lower.startsWith('bootstrap/')) {
    return LaravelLayer.CONFIG;
  }
  return LaravelLayer.ROOT;
}

export function extractProjectMetadata(files: LaravelFile[], skippedEntries: number): ProjectMetadata {
  let projectName = 'laravel-project';
  let laravelVersion = 'Not detected';
  let phpVersion = 'Not detected';
  let packages: string[] = [];

  const composerFile = files.find((f) => f.path === 'composer.json');
  if (composerFile) {
    try {
      const parsed = JSON.parse(composerFile.content) as {
        name?: string;
        require?: Record<string, string>;
        'require-dev'?: Record<string, string>;
      };
      if (parsed.name) {
        projectName = parsed.name;
      }
      if (parsed.require) {
        if (parsed.require['laravel/framework']) {
          laravelVersion = parsed.require['laravel/framework'];
        }
        if (parsed.require['php']) {
          phpVersion = parsed.require['php'];
        }
        packages = [
          ...Object.keys(parsed.require).filter((p) => p !== 'php'),
          ...Object.keys(parsed['require-dev'] ?? {}),
        ];
      }
    } catch {
      // Malformed composer.json handled gracefully
    }
  }

  return {
    projectName,
    laravelVersion,
    phpVersion,
    packages,
    totalFiles: files.length,
    skippedEntries,
    counts: {
      routes: files.filter((f) => f.layer === LaravelLayer.ROUTES).length,
      controllers: files.filter((f) => f.layer === LaravelLayer.CONTROLLERS).length,
      models: files.filter((f) => f.layer === LaravelLayer.MODELS).length,
      migrations: files.filter((f) => f.path.startsWith('database/migrations/')).length,
      tests: files.filter((f) => f.layer === LaravelLayer.TESTS).length,
      views: files.filter((f) => f.layer === LaravelLayer.VIEWS).length,
    },
  };
}

export async function parseLaravelZipBuffer(
  data: ArrayBuffer | Uint8Array
): Promise<ParsedLaravelArchive> {
  const zip = await JSZip.loadAsync(data);
  const rawPaths = Object.keys(zip.files).filter((key) => !zip.files[key].dir);
  const commonPrefix = detectCommonRootPrefix(rawPaths);

  const files: LaravelFile[] = [];
  let skippedEntries = 0;

  for (const rawPath of rawPaths) {
    const entry = zip.files[rawPath];
    const cleanPath = normalizeZipPath(rawPath, commonPrefix);

    if (shouldSkipZipEntry(cleanPath)) {
      if (!entry.dir && cleanPath.length > 0 && !cleanPath.startsWith('__MACOSX/')) {
        skippedEntries += 1;
      }
      continue;
    }

    const content = await entry.async('string');
    // Guard against mislabeled binary files containing null bytes
    if (content.includes('\u0000')) {
      skippedEntries += 1;
      continue;
    }

    files.push({
      path: cleanPath,
      content,
      originalContent: content,
      layer: classifyLaravelLayer(cleanPath),
      status: 'unchanged',
      size: content.length,
    });
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const metadata = extractProjectMetadata(files, skippedEntries);

  return { files, metadata };
}

export async function exportLaravelZipBlob(files: LaravelFile[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, file.content);
  }
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
