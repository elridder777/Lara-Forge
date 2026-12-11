import {
  AuditCategory,
  AuditFinding,
  AuditSeverity,
  DiffLine,
  LaravelFile,
  LaravelLayer,
  ProjectMetadata,
} from '../types/laravel';

export function analyzeLaravelProject(
  files: LaravelFile[],
  metadata: ProjectMetadata
): AuditFinding[] {
  const findings: AuditFinding[] = [];

  // 1. Check Laravel framework version & core dependencies in composer.json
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

  // 2. Inspect Controllers for inline validation, unpaginated ::all(), missing authorization, and raw SQL
  const controllers = files.filter((f) => f.layer === LaravelLayer.CONTROLLERS);
  for (const controller of controllers) {
    const hasInlineValidation = /\$request->validate\s*\(/.test(controller.content);
    if (hasInlineValidation) {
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

    const hasUnboundedAll = /[A-Z][A-Za-z0-9_]+::all\(\)/.test(controller.content);
    if (hasUnboundedAll) {
      findings.push({
        id: `unbounded-all-${controller.path}`,
        title: `Replace unbounded Model::all() with eager loading & pagination`,
        severity: AuditSeverity.CRITICAL,
        category: AuditCategory.PERFORMANCE,
        filePath: controller.path,
        description:
          'Calling ::all() loads the entire database table into memory and often triggers N+1 queries when relationships are serialized.',
        suggestedPrompt: `Replace ::all() in ${controller.path} with ->with(...) eager loading, query filtering, and ->paginate(15) wrapped in an API Resource collection.`,
      });
    }

    const hasRawSqlRisk = /DB::(raw|select)\s*\(\s*["'][^"']*\$/.test(controller.content);
    if (hasRawSqlRisk) {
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

  // 3. Inspect Models for $guarded = [] mass assignment risk
  const models = files.filter((f) => f.layer === LaravelLayer.MODELS);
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

  // 4. Inspect Routes for missing rate limiting or legacy controller strings
  const apiRoutes = files.find((f) => f.path === 'routes/api.php');
  if (apiRoutes) {
    if (!/throttle:/i.test(apiRoutes.content)) {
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
  }

  // 5. Inspect Migrations for missing indexes or down() rollbacks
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

  // 6. Inspect Test Coverage
  if (controllers.length > 0 && metadata.counts.tests === 0) {
    findings.push({
      id: 'missing-feature-tests',
      title: 'Generate Pest / PHPUnit Feature tests for controllers and routes',
      severity: AuditSeverity.ENHANCEMENT,
      category: AuditCategory.TESTING,
      filePath: 'tests/Feature',
      description:
        'Controllers and routes were detected in the archive, but no automated Feature or Unit tests exist under tests/.',
      suggestedPrompt:
        'Create comprehensive Laravel Feature tests under tests/Feature/ covering happy paths, validation errors, and authorization checks for the existing controllers.',
    });
  }

  // 7. Inspect .env.example safety
  const envExample = files.find((f) => f.path === '.env.example');
  if (envExample && /APP_ENV=production/.test(envExample.content) && /APP_DEBUG=true/.test(envExample.content)) {
    findings.push({
      id: 'env-debug-flag',
      title: 'Disable APP_DEBUG=true when APP_ENV=production in .env.example',
      severity: AuditSeverity.CRITICAL,
      category: AuditCategory.SECURITY,
      filePath: '.env.example',
      description:
        'Having APP_DEBUG=true paired with APP_ENV=production risks leaking stack traces and environment secrets.',
      suggestedPrompt: 'Set APP_DEBUG=false in .env.example and add safe queue/cache/session configuration defaults.',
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
