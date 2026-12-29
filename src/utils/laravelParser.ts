import JSZip from 'jszip';
import {
  LaravelFile,
  LaravelLayer,
  ParsedLaravelArchive,
  ProjectMetadata,
  ProjectStack,
} from '../types/laravel';

const DEPENDENCY_AND_CACHE_DIRS = [
  'vendor/',
  'node_modules/',
  'target/',
  '.git/',
  '__macosx/',
  'storage/framework/',
  'storage/logs/',
  'bootstrap/cache/',
  '.idea/',
  '.vscode/',
];

const KNOWN_BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'bmp',
  'tiff',
  'tif',
  'avif',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'pdf',
  'zip',
  'gz',
  'tar',
  'rar',
  '7z',
  'mp3',
  'mp4',
  'wav',
  'ogg',
  'webm',
  'mov',
  'wasm',
  'exe',
  'dll',
  'so',
  'dylib',
  'o',
  'a',
  'rlib',
  'rmeta',
  'sqlite',
  'sqlite3',
  'db',
  'phar',
  'class',
  'jar',
]);

const MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  pdf: 'application/pdf',
  zip: 'application/zip',
  gz: 'application/gzip',
  wasm: 'application/wasm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  json: 'application/json',
  sqlite: 'application/vnd.sqlite3',
  sqlite3: 'application/vnd.sqlite3',
  db: 'application/octet-stream',
};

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
    .filter((p) => p.length > 0 && !p.toLowerCase().startsWith('__macosx/'));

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
    'node_modules/',
  ]);

  if (knownProjectDirs.has(candidate.toLowerCase())) {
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

/**
 * Only skip directory placeholder entries themselves. No file in the archive is ever skipped.
 */
export function shouldSkipZipEntry(path: string): boolean {
  return !path || path.endsWith('/');
}

export function getFileExtension(path: string): string {
  const baseName = path.split('/').pop() ?? path;
  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return baseName.slice(dotIdx + 1).toLowerCase();
}

export function inferMimeType(path: string, isBinary: boolean): string {
  const ext = getFileExtension(path);
  if (ext && MIME_TYPES[ext]) {
    return MIME_TYPES[ext];
  }
  return isBinary ? 'application/octet-stream' : 'text/plain; charset=utf-8';
}

export function isDependencyOrCachePath(path: string): boolean {
  const lower = path.toLowerCase();
  const baseName = lower.split('/').pop() ?? '';
  if (DEPENDENCY_AND_CACHE_DIRS.some((dir) => lower.startsWith(dir))) {
    return true;
  }
  return (
    baseName === 'composer.lock' ||
    baseName === 'package-lock.json' ||
    baseName === 'yarn.lock' ||
    baseName === 'pnpm-lock.yaml' ||
    baseName === 'cargo.lock'
  );
}

export function isLikelyBinaryBytes(path: string, bytes: Uint8Array): boolean {
  const ext = getFileExtension(path);
  if (ext && KNOWN_BINARY_EXTENSIONS.has(ext)) {
    return true;
  }
  // Sample first 8KB for null bytes to catch unlabeled binary files
  const sampleLen = Math.min(bytes.byteLength, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) {
      return true;
    }
  }
  return false;
}

export function classifyLaravelLayer(path: string, isBinary = false): LaravelLayer {
  const lower = path.toLowerCase();

  // Group dependency/cache/build artifacts cleanly without hiding or skipping them
  if (isDependencyOrCachePath(lower)) {
    return LaravelLayer.DEPENDENCIES;
  }

  // Binary assets (images, fonts, sqlite, archives, etc.)
  if (isBinary) {
    return LaravelLayer.ASSETS_BINARY;
  }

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
  const projectFiles = files.filter((f) => f.layer !== LaravelLayer.DEPENDENCIES);
  const pool = projectFiles.length > 0 ? projectFiles : files;

  const hasComposer = pool.some((f) => f.path.toLowerCase() === 'composer.json');
  const hasCargo = pool.some((f) => f.path.toLowerCase() === 'cargo.toml');
  const hasPhp = pool.some((f) => f.path.toLowerCase().endsWith('.php'));
  const hasRs = pool.some((f) => f.path.toLowerCase().endsWith('.rs'));

  const isPhp = hasComposer || hasPhp;
  const isRust = hasCargo || hasRs;

  if (isPhp && isRust) return 'hybrid';
  if (isRust) return 'rust-laravel';
  return 'php-laravel';
}

export function extractProjectMetadata(files: LaravelFile[], skippedEntries = 0): ProjectMetadata {
  const stack = detectStack(files);

  let projectName = stack === 'rust-laravel' ? 'rust-laravel-project' : 'laravel-project';
  let laravelVersion = 'Not detected';
  let phpVersion = 'Not detected';
  let frameworkLabel = 'Laravel';
  let runtimeLabel = 'PHP';
  const packageSet = new Set<string>();

  const composerFile = files.find(
    (f) => f.path.toLowerCase() === 'composer.json' && !f.isBinary
  );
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

  const cargoFile = files.find((f) => f.path.toLowerCase() === 'cargo.toml' && !f.isBinary);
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
    binaryFiles: files.filter((f) => f.isBinary).length,
    dependencyFiles: files.filter((f) => f.layer === LaravelLayer.DEPENDENCIES).length,
    counts: {
      routes: files.filter((f) => f.layer === LaravelLayer.ROUTES).length,
      controllers: files.filter((f) => f.layer === LaravelLayer.CONTROLLERS).length,
      models: files.filter((f) => f.layer === LaravelLayer.MODELS).length,
      migrations: files.filter(
        (f) =>
          f.layer === LaravelLayer.MIGRATIONS &&
          (f.path.startsWith('database/migrations/') ||
            f.path.startsWith('migration/src/') ||
            f.path.startsWith('migrations/'))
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
  const decoder = new TextDecoder('utf-8', { fatal: false });

  for (const rawPath of rawPaths) {
    const entry = zip.files[rawPath];
    const cleanPath = normalizeZipPath(rawPath, commonPrefix);

    if (shouldSkipZipEntry(cleanPath)) {
      continue;
    }

    const bytes = await entry.async('uint8array');
    const binary = isLikelyBinaryBytes(cleanPath, bytes);
    const mimeType = inferMimeType(cleanPath, binary);

    if (binary) {
      files.push({
        path: cleanPath,
        content: '',
        originalContent: '',
        layer: classifyLaravelLayer(cleanPath, true),
        status: 'unchanged',
        size: bytes.byteLength,
        isBinary: true,
        mimeType,
        binaryData: bytes,
        originalBinaryData: bytes,
      });
    } else {
      const content = decoder.decode(bytes);
      files.push({
        path: cleanPath,
        content,
        originalContent: content,
        layer: classifyLaravelLayer(cleanPath, false),
        status: 'unchanged',
        size: bytes.byteLength,
        isBinary: false,
        mimeType,
      });
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const metadata = extractProjectMetadata(files, 0);

  return { files, metadata };
}

export async function exportLaravelZipBlob(files: LaravelFile[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) {
    if (file.isBinary && file.binaryData) {
      zip.file(file.path, file.binaryData);
    } else {
      zip.file(file.path, file.content);
    }
  }
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
