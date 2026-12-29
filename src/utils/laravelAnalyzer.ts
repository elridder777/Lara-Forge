import {
  AuditCategory,
  AuditFinding,
  AuditSeverity,
  DiffLine,
  LaravelFile,
  LaravelLayer,
  ProjectMetadata,
} from '../types/laravel';

function analyzePhpLaravel(files: LaravelFile[], metadata: ProjectMetadata): AuditFinding[] {
  const findings: AuditFinding[] = [];

  const composerFile = files.find((f) => f.path === 'composer.json');
  if (composerFile) {
    if (/(\^|>=|~)?(8|9|10)\./.test(metadata.laravelVersion)) {
      findings.push({
        id: 'upgrade-laravel-version',
        title: `Upgrade Laravel (${metadata.laravelVersion}) toward Laravel 11 conventions`,
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.UPGRADE,
        filePath: 'composer.json',
        description:
          'Older Laravel constraints rely on legacy Http/Kernel patterns and older PHP compatibility. Updating dependencies and aligning models with casts() improves maintainability.',
        suggestedPrompt:
          'Update composer.json constraints and modernize controllers, models (using casts() method), and routes to Laravel 11 best practices.',
      });
    }

    if (!metadata.packages.includes('laravel/sanctum')) {
      findings.push({
        id: 'missing-sanctum-auth',
        title: 'Add Laravel Sanctum API token authentication',
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.SECURITY,
        filePath: 'composer.json',
        description:
          'API routes exist or are planned without laravel/sanctum installed for lightweight SPA and token-based API authentication.',
        suggestedPrompt:
          'Install/configure laravel/sanctum in composer.json, add HasApiTokens to App\\Models\\User, create an AuthController for token login/logout/register, and protect API routes with auth:sanctum.',
      });
    }
  }

  const controllers = files.filter(
    (f) => f.layer === LaravelLayer.CONTROLLERS && f.path.toLowerCase().endsWith('.php')
  );
  for (const controller of controllers) {
    if (/\$request->validate\s*\(/.test(controller.content)) {
      findings.push({
        id: `form-request-${controller.path}`,
        title: `Extract inline validation into FormRequest (${controller.path.split('/').pop()})`,
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.ARCHITECTURE,
        filePath: controller.path,
        description:
          'Inline $request->validate() calls mix HTTP validation rules with controller orchestration. Extracting dedicated FormRequest classes cleans up controller methods and enables reusable authorization.',
        suggestedPrompt: `Extract inline validation in ${controller.path} into dedicated app/Http/Requests/* FormRequest classes with authorize() and typed rules().`,
      });
    }

    if (/[A-Z][A-Za-z0-9_]+::all\(\)/.test(controller.content)) {
      findings.push({
        id: `unbounded-all-${controller.path}`,
        title: 'Replace unbounded Model::all() with eager loading & pagination',
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.PERFORMANCE,
        filePath: controller.path,
        description:
          'Calling ::all() loads the entire database table into memory and often triggers N+1 queries when relationships are serialized.',
        suggestedPrompt: `Replace ::all() in ${controller.path} with ->with(...) eager loading, query filtering, and ->paginate(15) wrapped in an API Resource collection.`,
      });
    }

    if (/DB::(raw|select)\s*\(\s*["'][^"']*\$/.test(controller.content)) {
      findings.push({
        id: `raw-sql-${controller.path}`,
        title: `Parameterize raw SQL query in ${controller.path.split('/').pop()}`,
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.SECURITY,
        filePath: controller.path,
        description:
          'Detected variable interpolation inside DB::raw() or DB::select(). Always use parameter bindings (?) or Eloquent query builder methods to prevent SQL injection.',
        suggestedPrompt: `Refactor interpolated raw SQL queries in ${controller.path} to use Eloquent query builder or bound parameters.`,
      });
    }
  }

  const models = files.filter(
    (f) => f.layer === LaravelLayer.MODELS && f.path.toLowerCase().endsWith('.php')
  );
  for (const model of models) {
    if (/\$guarded\s*=\s*\[\s*\]/.test(model.content)) {
      findings.push({
        id: `mass-assignment-${model.path}`,
        title: `Replace $guarded = [] with explicit $fillable on ${model.path.split('/').pop()}`,
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.SECURITY,
        filePath: model.path,
        description:
          'Setting $guarded = [] disables Laravel mass-assignment protection completely, allowing unintended column overwrites if unvalidated request payloads are passed.',
        suggestedPrompt: `Replace $guarded = [] in ${model.path} with an explicit protected $fillable array and add strong property casts() and relationships.`,
      });
    }
  }

  const apiRoutes = files.find((f) => f.path === 'routes/api.php');
  if (apiRoutes && !/throttle:/i.test(apiRoutes.content)) {
    findings.push({
      id: 'api-rate-limiting',
      title: 'Add API rate limiting middleware (throttle:api)',
      severity: AuditSeverity.RECOMMENDED,
      category: AuditCategory.SECURITY,
      filePath: 'routes/api.php',
      description:
        'API endpoints lack explicit throttle middleware, leaving authentication and write endpoints exposed to brute-force or burst traffic.',
      suggestedPrompt:
        'Wrap routes in routes/api.php with throttle:api rate limiting, group protected routes under auth:sanctum, and add a /health endpoint.',
    });
  }

  const migrations = files.filter((f) => f.path.startsWith('database/migrations/'));
  for (const migration of migrations) {
    if (!/function\s+down\s*\(/.test(migration.content)) {
      findings.push({
        id: `migration-down-${migration.path}`,
        title: `Add down() rollback method to ${migration.path.split('/').pop()}`,
        severity: AuditSeverity.ENHANCEMENT,
        category: AuditCategory.ARCHITECTURE,
        filePath: migration.path,
        description:
          'Migration lacks a down() method, preventing safe schema rollbacks during deployment failures.',
        suggestedPrompt: `Add a complete down() rollback method and useful column indexes to ${migration.path}.`,
      });
    }
  }

  const envExample = files.find((f) => f.path === '.env.example');
  if (
    envExample &&
    /APP_ENV=production/.test(envExample.content) &&
    /APP_DEBUG=true/.test(envExample.content)
  ) {
    findings.push({
      id: 'env-debug-flag',
      title: 'Disable APP_DEBUG=true when APP_ENV=production in .env.example',
      severity: AuditSeverity.CRITICAL,
      category: AuditCategory.SECURITY,
      filePath: '.env.example',
      description:
        'Having APP_DEBUG=true paired with APP_ENV=production risks leaking stack traces and environment secrets.',
      suggestedPrompt:
        'Set APP_DEBUG=false in .env.example and add safe queue/cache/session configuration defaults.',
    });
  }

  return findings;
}

function analyzeRustLaravel(files: LaravelFile[], metadata: ProjectMetadata): AuditFinding[] {
  const findings: AuditFinding[] = [];

  const cargoFile = files.find((f) => f.path.toLowerCase() === 'cargo.toml');
  if (cargoFile) {
    const hasValidator =
      metadata.packages.includes('validator') || metadata.packages.includes('garde');
    if (!hasValidator) {
      findings.push({
        id: 'rust-missing-validator',
        title: 'Add typed request validation crate (validator) to Cargo.toml',
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.ARCHITECTURE,
        filePath: cargoFile.path,
        description:
          'No validation crate (validator or garde) was detected. Adding #[derive(Validate)] on request DTO structs mirrors Laravel FormRequest validation with compile-time safety.',
        suggestedPrompt:
          'Add validator = { version = "0.18", features = ["derive"] } to Cargo.toml and validate incoming JSON payloads in controllers with structured 422 error responses.',
      });
    }

    const hasTracing = metadata.packages.includes('tracing');
    if (!hasTracing) {
      findings.push({
        id: 'rust-missing-tracing',
        title: 'Add structured logging with tracing & tower-http TraceLayer',
        severity: AuditSeverity.ENHANCEMENT,
        category: AuditCategory.ARCHITECTURE,
        filePath: cargoFile.path,
        description:
          'Structured tracing makes async controller latency, database queries, and errors easy to diagnose in production.',
        suggestedPrompt:
          'Add tracing and tracing-subscriber to Cargo.toml and configure request tracing middleware in the router setup.',
      });
    }
  }

  const rsControllers = files.filter(
    (f) => f.layer === LaravelLayer.CONTROLLERS && f.path.toLowerCase().endsWith('.rs')
  );
  for (const controller of rsControllers) {
    if (/\.unwrap\(\)|\.expect\(/.test(controller.content)) {
      findings.push({
        id: `rust-unwrap-${controller.path}`,
        title: `Replace .unwrap() / .expect() with typed Result error handling (${controller.path.split('/').pop()})`,
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.SECURITY,
        filePath: controller.path,
        description:
          'Calling .unwrap() or .expect() inside request handlers can panic the async worker task and drop client connections instead of returning a proper HTTP error response.',
        suggestedPrompt: `Refactor .unwrap() and .expect() calls in ${controller.path} to propagate errors with ? into a proper Result / HTTP error response.`,
      });
    }

    if (/(query|execute|from_sql_and_values|Statement::from_string)\s*\([\s\S]{0,200}?format!\s*\(/.test(controller.content)) {
      findings.push({
        id: `rust-raw-sql-${controller.path}`,
        title: `Parameterize SQL query built with format!() in ${controller.path.split('/').pop()}`,
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.SECURITY,
        filePath: controller.path,
        description:
          'Detected format!() string interpolation inside a SQL query. Use bound query parameters (.bind(...) or SeaORM Condition::all()) to prevent SQL injection.',
        suggestedPrompt: `Replace format!() SQL string interpolation in ${controller.path} with bound parameterized queries or SeaORM typed filters.`,
      });
    }
  }

  const configFiles = files.filter(
    (f) =>
      f.path.toLowerCase().endsWith('.yaml') ||
      f.path.toLowerCase().endsWith('.yml') ||
      f.path.toLowerCase().endsWith('.rs')
  );
  for (const cfg of configFiles) {
    if (/allow_origin\s*:\s*\[?\s*["']\*["']|CorsLayer::permissive\(\)/.test(cfg.content)) {
      findings.push({
        id: `rust-permissive-cors-${cfg.path}`,
        title: `Restrict wildcard CORS configuration in ${cfg.path.split('/').pop()}`,
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.SECURITY,
        filePath: cfg.path,
        description:
          'Wildcard CORS origins or CorsLayer::permissive() allow any external origin to call your API endpoints.',
        suggestedPrompt: `Replace wildcard CORS configuration in ${cfg.path} with an explicit allow-list driven by environment configuration.`,
      });
    }
  }

  const rsMigrations = files.filter(
    (f) =>
      (f.path.startsWith('migration/src/') || f.path.startsWith('migrations/')) &&
      f.path.toLowerCase().endsWith('.rs') &&
      !f.path.endsWith('lib.rs') &&
      !f.path.endsWith('main.rs')
  );
  for (const migration of rsMigrations) {
    if (/async\s+fn\s+up/.test(migration.content) && !/async\s+fn\s+down/.test(migration.content)) {
      findings.push({
        id: `rust-migration-down-${migration.path}`,
        title: `Add async fn down() rollback to ${migration.path.split('/').pop()}`,
        severity: AuditSeverity.ENHANCEMENT,
        category: AuditCategory.ARCHITECTURE,
        filePath: migration.path,
        description:
          'Migration implements up() without a matching down() rollback handler, preventing safe schema reverts.',
        suggestedPrompt: `Implement async fn down() in ${migration.path} to cleanly drop or revert the schema changes from up().`,
      });
    }
  }

  const rsModels = files.filter(
    (f) => f.layer === LaravelLayer.MODELS && f.path.toLowerCase().endsWith('.rs')
  );
  for (const model of rsModels) {
    if (/find\(\)\.all\(/.test(model.content)) {
      findings.push({
        id: `rust-unbounded-all-${model.path}`,
        title: `Add pagination to unbounded .find().all() in ${model.path.split('/').pop()}`,
        severity: AuditSeverity.RECOMMENDED,
        category: AuditCategory.PERFORMANCE,
        filePath: model.path,
        description:
          'Loading every row with .find().all() can exhaust memory as tables grow. Prefer .paginate(db, page_size) for list endpoints.',
        suggestedPrompt: `Replace unbounded .find().all() calls in ${model.path} with paginated queries using SeaORM .paginate() or LIMIT/OFFSET parameters.`,
      });
    }
  }

  return findings;
}

export function analyzeLaravelProject(
  files: LaravelFile[],
  metadata: ProjectMetadata
): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const sourceFiles = files.filter(
    (f) => !f.isBinary && f.layer !== LaravelLayer.DEPENDENCIES
  );

  if (metadata.stack === 'php-laravel' || metadata.stack === 'hybrid') {
    findings.push(...analyzePhpLaravel(sourceFiles, metadata));
  }

  if (metadata.stack === 'rust-laravel' || metadata.stack === 'hybrid') {
    findings.push(...analyzeRustLaravel(sourceFiles, metadata));
  }

  const hasControllers = sourceFiles.some((f) => f.layer === LaravelLayer.CONTROLLERS);
  if (hasControllers && metadata.counts.tests === 0) {
    findings.push({
      id: 'missing-feature-tests',
      title:
        metadata.stack === 'rust-laravel'
          ? 'Add integration tests under tests/ for controllers and routes'
          : 'Generate Pest / PHPUnit Feature tests for controllers and routes',
      severity: AuditSeverity.ENHANCEMENT,
      category: AuditCategory.TESTING,
      filePath: metadata.stack === 'rust-laravel' ? 'tests/requests' : 'tests/Feature',
      description:
        'Controllers and routes were detected in the archive, but no automated tests exist under tests/.',
      suggestedPrompt:
        metadata.stack === 'rust-laravel'
          ? 'Create async Rust integration tests under tests/ covering happy paths, validation errors, and error responses for the existing controllers.'
          : 'Create comprehensive Laravel Feature tests under tests/Feature/ covering happy paths, validation errors, and authorization checks for the existing controllers.',
    });
  }

  const severityRank: Record<AuditSeverity, number> = {
    [AuditSeverity.CRITICAL]: 0,
    [AuditSeverity.RECOMMENDED]: 1,
    [AuditSeverity.ENHANCEMENT]: 2,
  };

  findings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  return findings;
}

export function computeLineDiff(oldContent: string, newContent: string): DiffLine[] {
  const oldLines = oldContent === '' ? [] : oldContent.split('\n');
  const newLines = newContent === '' ? [] : newContent.split('\n');

  const n = oldLines.length;
  const m = newLines.length;

  // Fallback for very large files to keep diff computation instantaneous
  if (n * m > 250000) {
    const result: DiffLine[] = [];
    oldLines.forEach((line, idx) => {
      result.push({ type: 'remove', content: line, oldLineNumber: idx + 1, newLineNumber: null });
    });
    newLines.forEach((line, idx) => {
      result.push({ type: 'add', content: line, oldLineNumber: null, newLineNumber: idx + 1 });
    });
    return result;
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let oldNum = 1;
  let newNum = 1;

  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      diff.push({
        type: 'context',
        content: oldLines[i],
        oldLineNumber: oldNum++,
        newLineNumber: newNum++,
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({
        type: 'remove',
        content: oldLines[i],
        oldLineNumber: oldNum++,
        newLineNumber: null,
      });
      i++;
    } else {
      diff.push({
        type: 'add',
        content: newLines[j],
        oldLineNumber: null,
        newLineNumber: newNum++,
      });
      j++;
    }
  }

  while (i < n) {
    diff.push({
      type: 'remove',
      content: oldLines[i],
      oldLineNumber: oldNum++,
      newLineNumber: null,
    });
    i++;
  }

  while (j < m) {
    diff.push({
      type: 'add',
      content: newLines[j],
      oldLineNumber: null,
      newLineNumber: newNum++,
    });
    j++;
  }

  return diff;
}
