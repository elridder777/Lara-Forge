import JSZip from 'jszip';
import {
  LaravelFile,
  LaravelLayer,
  ParsedLaravelArchive,
  ProjectMetadata,
  ProjectStack,
} from '../types/laravel';

const IGNORED_DIRECTORIES = [
  'vendor/',
  'node_modules/',
  'target/',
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
  'rs',
  'toml',
  'json',
  'js',
  'ts',
  'jsx',
  'tsx',
  'vue',
  'css',
  'scss',
  'html',
  'tera',
  'askama',
  'hbs',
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
  'cargo.toml',
  'rust-toolchain.toml',
  'rustfmt.toml',
  'clippy.toml',
  'package.json',
  'vite.config.js',
  'vite.config.ts',
]);

const RUST_FRAMEWORKS = [
  { crate: 'loco-rs', label: 'Loco.rs' },
  { crate: 'axum', label: 'Axum' },
  { crate: 'actix-web', label: 'Actix Web' },
  { crate: 'rocket', label: 'Rocket' },
  { crate: 'poem', label: 'Poem' },
  { crate: 'salvo', label: 'Salvo' },
  { crate: 'warp', label: 'Warp' },
  { crate: 'ntex', label: 'Ntex' },
  { crate: 'tide', label: 'Tide' },
];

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

  // Only strip if the prefix wraps a project root indicator
  // rather than being an actual top-level Laravel or Rust directory.
  const knownProjectDirs = new Set([
    'app/',
    'src/',
    'migration/',
    'bootstrap/',
    'config/',
    'database/',
    'public/',
    'resources/',
    'assets/',
    'routes/',
    'storage/',
    'tests/',
    'vendor/',
    'target/',
  ]);

  if (knownProjectDirs.has(candidate)) {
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

  // Skip oversized lockfiles from editor clutter while preserving manifests
  if (
    baseName === 'composer.lock' ||
    baseName === 'package-lock.json' ||
    baseName === 'cargo.lock'
  ) {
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

  // Routes (PHP Laravel + Rust Loco/Axum/Actix)
  if (
    lower.startsWith('routes/') ||
    lower.startsWith('src/routes/') ||
    lower === 'src/app.rs' ||
    lower === 'src/routes.rs' ||
    lower === 'src/router.rs'
  ) {
    return LaravelLayer.ROUTES;
  }

  // Controllers / Handlers
  if (
    lower.startsWith('app/http/controllers/') ||
    lower.startsWith('src/controllers/') ||
    lower.startsWith('src/handlers/')
  ) {
    return LaravelLayer.CONTROLLERS;
  }

  // Models / Entities
  if (
    lower.startsWith('app/models/') ||
    lower.startsWith('src/models/') ||
    lower.startsWith('src/entities/')
  ) {
    return LaravelLayer.MODELS;
  }

  // Migrations / Seeders / Fixtures
  if (
    lower.startsWith('database/migrations/') ||
    lower.startsWith('database/seeders/') ||
    lower.startsWith('database/factories/') ||
    lower.startsWith('migration/') ||
    lower.startsWith('migrations/') ||
    lower.startsWith('src/fixtures/') ||
    lower.startsWith('src/seeds/')
  ) {
    return LaravelLayer.MIGRATIONS;
  }

  // Requests / Middleware / Policies / Extractors
  if (
    lower.startsWith('app/http/requests/') ||
    lower.startsWith('app/http/middleware/') ||
    lower.startsWith('app/http/resources/') ||
    lower.startsWith('app/policies/') ||
    lower.startsWith('src/middleware/') ||
    lower.startsWith('src/requests/') ||
    lower.startsWith('src/extractors/') ||
    lower.startsWith('src/policies/')
  ) {
    return LaravelLayer.REQUESTS_MIDDLEWARE;
  }

  // Services / Workers / Jobs / Mailers / Tasks
  if (
    lower.startsWith('app/services/') ||
    lower.startsWith('app/actions/') ||
    lower.startsWith('app/jobs/') ||
    lower.startsWith('app/events/') ||
    lower.startsWith('app/listeners/') ||
    lower.startsWith('app/mail/') ||
    lower.startsWith('app/notifications/') ||
    lower.startsWith('src/services/') ||
    lower.startsWith('src/workers/') ||
    lower.startsWith('src/tasks/') ||
    lower.startsWith('src/mailers/') ||
    lower.startsWith('src/jobs/')
  ) {
    return LaravelLayer.SERVICES_JOBS;
  }

  // Views / Templates
  if (
    lower.startsWith('resources/views/') ||
    lower.endsWith('.blade.php') ||
    lower.startsWith('assets/views/') ||
    lower.startsWith('templates/') ||
    lower.startsWith('src/views/') ||
    lower.endsWith('.tera') ||
    lower.endsWith('.html')
  ) {
    return LaravelLayer.VIEWS;
  }

  // Tests
  if (lower.startsWith('tests/')) {
    return LaravelLayer.TESTS;
  }

  // Config / Bootstrap / Cargo workspace config
  if (
    lower.startsWith('config/') ||
    lower.startsWith('bootstrap/') ||
    lower === 'src/config.rs' ||
    lower === 'src/initializers/' ||
    lower.startsWith('src/initializers/')
  ) {
    return LaravelLayer.CONFIG;
  }

  return LaravelLayer.ROOT;
}

export interface ParsedCargoManifest {
  name?: string;
  edition?: string;
  rustVersion?: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export function parseCargoToml(tomlContent: string): ParsedCargoManifest {
  const result: ParsedCargoManifest = {
    dependencies: {},
    devDependencies: {},
  };

  let section = '';
  const lines = tomlContent.split(/\r?\n/);

  for (const rawLine of lines) {
    const commentIndex = rawLine.indexOf('#');
    const line = (commentIndex >= 0 ? rawLine.slice(0, commentIndex) : rawLine).trim();
    if (!line) continue;

    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch) {
      section = sectionMatch[1].trim().toLowerCase();
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/.exec(line);
    if (!kvMatch) continue;

    const key = kvMatch[1].trim();
    const rawVal = kvMatch[2].trim();

    if (section === 'package') {
      const strVal = rawVal.replace(/^["']|["']$/g, '');
      if (key === 'name') result.name = strVal;
      if (key === 'edition') result.edition = strVal;
      if (key === 'rust-version') result.rustVersion = strVal;
      continue;
    }

    if (section === 'dependencies' || section === 'dev-dependencies') {
      const versionMatch =
        /^["']([^"']+)["']$/.exec(rawVal) ?? /version\s*=\s*["']([^"']+)["']/.exec(rawVal);
      const version = versionMatch ? versionMatch[1] : '*';
      if (section === 'dependencies') {
        result.dependencies[key] = version;
      } else {
        result.devDependencies[key] = version;
      }
    }
  }

  return result;
}

function detectStack(files: LaravelFile[]): ProjectStack {
  const hasComposer = files.some((f) => f.path.toLowerCase() === 'composer.json');
  const hasCargo = files.some((f) => f.path.toLowerCase() === 'cargo.toml');
  const hasPhp = files.some((f) => f.path.toLowerCase().endsWith('.php'));
  const hasRs = files.some((f) => f.path.toLowerCase().endsWith('.rs'));

  const isPhp = hasComposer || hasPhp;
  const isRust = hasCargo || hasRs;

  if (isPhp && isRust) return 'hybrid';
  if (isRust) return 'rust-laravel';
  return 'php-laravel';
}

export function extractProjectMetadata(files: LaravelFile[], skippedEntries: number): ProjectMetadata {
  const stack = detectStack(files);

  let projectName = stack === 'rust-laravel' ? 'rust-laravel-project' : 'laravel-project';
  let laravelVersion = 'Not detected';
  let phpVersion = 'Not detected';
  let frameworkLabel = 'Laravel';
  let runtimeLabel = 'PHP';
  const packageSet = new Set<string>();

  const composerFile = files.find((f) => f.path.toLowerCase() === 'composer.json');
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
        Object.keys(parsed.require)
          .filter((p) => p !== 'php')
          .forEach((p) => packageSet.add(p));
      }
      Object.keys(parsed['require-dev'] ?? {}).forEach((p) => packageSet.add(p));
    } catch {
      // Malformed composer.json handled gracefully
    }
  }

  const cargoFile = files.find((f) => f.path.toLowerCase() === 'cargo.toml');
  if (cargoFile) {
    const cargo = parseCargoToml(cargoFile.content);
    const allDeps = { ...cargo.dependencies, ...cargo.devDependencies };
    Object.keys(allDeps).forEach((dep) => packageSet.add(dep));

    const matchedFramework = RUST_FRAMEWORKS.find((fw) => fw.crate in allDeps);
    const rustFwLabel = matchedFramework ? matchedFramework.label : 'Rust Web';
    const rustFwVersion = matchedFramework ? allDeps[matchedFramework.crate] : 'Detected';
    const rustRuntime = cargo.rustVersion
      ? `Rust ${cargo.rustVersion}`
      : cargo.edition
        ? `Edition ${cargo.edition}`
        : 'Edition 2021';

    if (stack === 'rust-laravel') {
      projectName = cargo.name ?? projectName;
      frameworkLabel = rustFwLabel;
      laravelVersion = rustFwVersion;
      runtimeLabel = 'Rust';
      phpVersion = rustRuntime;
    } else if (stack === 'hybrid') {
      frameworkLabel = `Laravel + ${rustFwLabel}`;
      runtimeLabel = 'PHP / Rust';
      if (laravelVersion === 'Not detected') {
        laravelVersion = rustFwVersion;
      }
      if (phpVersion === 'Not detected') {
        phpVersion = rustRuntime;
      } else {
        phpVersion = `${phpVersion} · ${rustRuntime}`;
      }
    }
  } else if (stack === 'rust-laravel') {
    frameworkLabel = 'Rust Web';
    runtimeLabel = 'Rust';
    phpVersion = 'Rust';
  }

  return {
    projectName,
    stack,
    frameworkLabel,
    runtimeLabel,
    laravelVersion,
    phpVersion,
    packages: Array.from(packageSet),
    totalFiles: files.length,
    skippedEntries,
    counts: {
      routes: files.filter((f) => f.layer === LaravelLayer.ROUTES).length,
      controllers: files.filter((f) => f.layer === LaravelLayer.CONTROLLERS).length,
      models: files.filter((f) => f.layer === LaravelLayer.MODELS).length,
      migrations: files.filter(
        (f) =>
          f.path.startsWith('database/migrations/') ||
          f.path.startsWith('migration/src/') ||
          f.path.startsWith('migrations/')
      ).length,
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
