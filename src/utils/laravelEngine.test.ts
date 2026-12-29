import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyLaravelLayer,
  detectCommonRootPrefix,
  exportLaravelZipBlob,
  normalizeZipPath,
  parseCargoToml,
  parseLaravelZipBuffer,
  shouldSkipZipEntry,
} from './laravelParser';
import { analyzeLaravelProject, computeLineDiff } from './laravelAnalyzer';
import { createSampleLaravelZipBytes } from './sampleLaravelProject';
import { createSampleRustZipBytes } from './sampleRustProject';
import { tokenizeCodeLine } from './syntaxHighlight';
import { AuditSeverity, LaravelLayer } from '../types/laravel';

test('detectCommonRootPrefix strips outer archive wrapper folder without stripping Laravel root folders', () => {
  const wrapped = detectCommonRootPrefix([
    'shop-api/composer.json',
    'shop-api/routes/api.php',
    'shop-api/app/Models/Order.php',
  ]);
  assert.equal(wrapped, 'shop-api/');
  assert.equal(normalizeZipPath('shop-api/routes/api.php', wrapped), 'routes/api.php');

  const direct = detectCommonRootPrefix([
    'app/Models/Order.php',
    'app/Http/Controllers/OrderController.php',
  ]);
  assert.equal(direct, '');
});

test('shouldSkipZipEntry filters vendor/node_modules/binaries and preserves Laravel source files', () => {
  assert.equal(shouldSkipZipEntry('vendor/laravel/framework/src/File.php'), true);
  assert.equal(shouldSkipZipEntry('node_modules/vite/index.js'), true);
  assert.equal(shouldSkipZipEntry('.git/HEAD'), true);
  assert.equal(shouldSkipZipEntry('public/logo.png'), true);

  assert.equal(shouldSkipZipEntry('composer.json'), false);
  assert.equal(shouldSkipZipEntry('.env.example'), false);
  assert.equal(shouldSkipZipEntry('routes/api.php'), false);
  assert.equal(shouldSkipZipEntry('app/Http/Controllers/OrderController.php'), false);
  assert.equal(shouldSkipZipEntry('resources/views/welcome.blade.php'), false);
});

test('classifyLaravelLayer maps files into accurate Laravel architectural layers', () => {
  assert.equal(classifyLaravelLayer('routes/api.php'), LaravelLayer.ROUTES);
  assert.equal(classifyLaravelLayer('app/Http/Controllers/OrderController.php'), LaravelLayer.CONTROLLERS);
  assert.equal(classifyLaravelLayer('app/Models/Order.php'), LaravelLayer.MODELS);
  assert.equal(classifyLaravelLayer('app/Http/Requests/StoreOrderRequest.php'), LaravelLayer.REQUESTS_MIDDLEWARE);
  assert.equal(classifyLaravelLayer('database/migrations/2025_01_01_create_orders.php'), LaravelLayer.MIGRATIONS);
  assert.equal(classifyLaravelLayer('tests/Feature/OrderTest.php'), LaravelLayer.TESTS);
});

test('sample Laravel zip parses cleanly, detects security/architecture findings, and roundtrips export', async () => {
  const bytes = await createSampleLaravelZipBytes();
  const parsed = await parseLaravelZipBuffer(bytes);

  assert.equal(parsed.metadata.projectName, 'acme/laravel-commerce-api');
  assert.equal(parsed.metadata.laravelVersion, '^10.10');
  assert.equal(parsed.metadata.counts.controllers, 2);
  assert.equal(parsed.metadata.counts.models, 3);

  const findings = analyzeLaravelProject(parsed.files, parsed.metadata);
  assert.ok(findings.some((f) => f.severity === AuditSeverity.CRITICAL && f.id.includes('mass-assignment')));
  assert.ok(findings.some((f) => f.severity === AuditSeverity.CRITICAL && f.id.includes('raw-sql')));
  assert.ok(findings.some((f) => f.id === 'api-rate-limiting'));
  assert.ok(findings.some((f) => f.id === 'missing-feature-tests'));
  assert.equal(findings[0].severity, AuditSeverity.CRITICAL);

  const modifiedFiles = parsed.files.map((file) =>
    file.path === 'app/Models/Order.php'
      ? { ...file, content: file.content.replace('protected $guarded = [];', "protected $fillable = ['user_id', 'total_cents'];") }
      : file
  );

  const exportedBlob = await exportLaravelZipBlob(modifiedFiles);
  const exportedBytes = await exportedBlob.arrayBuffer();
  const reparsed = await parseLaravelZipBuffer(exportedBytes);
  const updatedOrder = reparsed.files.find((f) => f.path === 'app/Models/Order.php');
  assert.ok(updatedOrder?.content.includes("protected $fillable = ['user_id', 'total_cents'];"));
});

test('computeLineDiff accurately marks context, additions, and removals with line numbers', () => {
  const oldCode = ['<?php', 'Route::get("/orders", [OrderController::class, "index"]);', 'return [];'].join('\n');
  const newCode = [
    '<?php',
    'Route::middleware("throttle:api")->group(function () {',
    '    Route::get("/orders", [OrderController::class, "index"]);',
    '});',
    'return [];',
  ].join('\n');

  const diff = computeLineDiff(oldCode, newCode);
  const adds = diff.filter((d) => d.type === 'add');
  const removes = diff.filter((d) => d.type === 'remove');
  const context = diff.filter((d) => d.type === 'context');

  assert.equal(context.length, 2);
  assert.equal(removes.length, 1);
  assert.equal(adds.length, 3);
});

test('tokenizeCodeLine classifies PHP keywords, variables, types, strings, and comments', () => {
  const phpLine = "    $order = Order::create(['status' => 'pending']); // init";
  const tokens = tokenizeCodeLine(phpLine, 'app/Http/Controllers/OrderController.php');

  assert.ok(tokens.some((t) => t.kind === 'variable' && t.text === '$order'));
  assert.ok(tokens.some((t) => t.kind === 'type' && t.text === 'Order'));
  assert.ok(tokens.some((t) => t.kind === 'string' && t.text === "'status'"));
  assert.ok(tokens.some((t) => t.kind === 'comment' && t.text === '// init'));

  const envTokens = tokenizeCodeLine('APP_DEBUG=true', '.env.example');
  assert.deepEqual(envTokens, [
    { kind: 'variable', text: 'APP_DEBUG' },
    { kind: 'plain', text: '=' },
    { kind: 'keyword', text: 'true' },
  ]);

  const jsonTokens = tokenizeCodeLine('  "laravel/framework": "^10.10",', 'composer.json');
  assert.ok(jsonTokens.some((t) => t.kind === 'variable' && t.text === '"laravel/framework"'));
  assert.ok(jsonTokens.some((t) => t.kind === 'string' && t.text === '"^10.10"'));
});

test('supports Laravel-for-Rust (Loco.rs / Axum / SeaORM) zip parsing, Cargo.toml, audits, and export roundtrip', async () => {
  assert.equal(shouldSkipZipEntry('target/debug/acme'), true);
  assert.equal(shouldSkipZipEntry('Cargo.lock'), true);
  assert.equal(shouldSkipZipEntry('Cargo.toml'), false);
  assert.equal(shouldSkipZipEntry('src/controllers/orders.rs'), false);
  assert.equal(shouldSkipZipEntry('assets/views/welcome.tera'), false);

  assert.equal(classifyLaravelLayer('src/app.rs'), LaravelLayer.ROUTES);
  assert.equal(classifyLaravelLayer('src/controllers/orders.rs'), LaravelLayer.CONTROLLERS);
  assert.equal(classifyLaravelLayer('src/models/orders.rs'), LaravelLayer.MODELS);
  assert.equal(classifyLaravelLayer('migration/src/m20250110_000001_create_orders.rs'), LaravelLayer.MIGRATIONS);
  assert.equal(classifyLaravelLayer('assets/views/welcome.tera'), LaravelLayer.VIEWS);

  const cargo = parseCargoToml(`[package]
name = "demo-rs"
edition = "2021"
rust-version = "1.81"

[dependencies]
loco-rs = "0.13"
sea-orm = { version = "1.1", features = ["sqlx-postgres"] }
`);
  assert.equal(cargo.name, 'demo-rs');
  assert.equal(cargo.edition, '2021');
  assert.equal(cargo.rustVersion, '1.81');
  assert.equal(cargo.dependencies['loco-rs'], '0.13');
  assert.equal(cargo.dependencies['sea-orm'], '1.1');

  const bytes = await createSampleRustZipBytes();
  const parsed = await parseLaravelZipBuffer(bytes);
  assert.equal(parsed.metadata.stack, 'rust-laravel');
  assert.equal(parsed.metadata.projectName, 'acme-commerce-rs');
  assert.equal(parsed.metadata.frameworkLabel, 'Loco.rs');
  assert.equal(parsed.metadata.laravelVersion, '0.13');
  assert.equal(parsed.metadata.counts.controllers, 2);
  assert.equal(parsed.metadata.counts.models, 2);
  assert.equal(parsed.metadata.counts.migrations, 1);

  const findings = analyzeLaravelProject(parsed.files, parsed.metadata);
  assert.ok(findings.some((f) => f.severity === AuditSeverity.CRITICAL && f.id.includes('rust-unwrap')));
  assert.ok(findings.some((f) => f.severity === AuditSeverity.CRITICAL && f.id.includes('rust-raw-sql')));
  assert.ok(findings.some((f) => f.id.includes('rust-permissive-cors')));
  assert.ok(findings.some((f) => f.id === 'rust-missing-validator'));
  assert.ok(findings.some((f) => f.id.includes('rust-migration-down')));
  assert.ok(findings.some((f) => f.id === 'missing-feature-tests'));

  const modifiedFiles = parsed.files.map((file) =>
    file.path === 'src/controllers/orders.rs'
      ? { ...file, content: file.content.replace('.unwrap()', '?') }
      : file
  );
  const exportedBlob = await exportLaravelZipBlob(modifiedFiles);
  const reparsed = await parseLaravelZipBuffer(await exportedBlob.arrayBuffer());
  const updatedOrders = reparsed.files.find((f) => f.path === 'src/controllers/orders.rs');
  assert.ok(updatedOrders?.content.includes('OrderEntity::find().all(&ctx.db).await?;'));
});

test('tokenizeCodeLine highlights Rust and TOML tokens', () => {
  const rustAttr = tokenizeCodeLine('#[derive(Debug, Serialize)]', 'src/models/orders.rs');
  assert.ok(rustAttr.some((t) => t.kind === 'tag' && t.text === '#[derive(Debug, Serialize)]'));

  const rustFn = tokenizeCodeLine("pub async fn show<'a>(State(ctx): State<AppContext>) -> Result<Response> {", 'src/controllers/orders.rs');
  assert.ok(rustFn.some((t) => t.kind === 'keyword' && t.text === 'pub'));
  assert.ok(rustFn.some((t) => t.kind === 'keyword' && t.text === 'async'));
  assert.ok(rustFn.some((t) => t.kind === 'variable' && t.text === "'a"));
  assert.ok(rustFn.some((t) => t.kind === 'type' && t.text === 'AppContext'));

  const rustMacro = tokenizeCodeLine('    let sql = format!("SELECT 1");', 'src/controllers/orders.rs');
  assert.ok(rustMacro.some((t) => t.kind === 'tag' && t.text === 'format!'));
  assert.ok(rustMacro.some((t) => t.kind === 'string' && t.text === '"SELECT 1"'));

  const tomlSection = tokenizeCodeLine('[dependencies]', 'Cargo.toml');
  assert.deepEqual(tomlSection, [{ kind: 'tag', text: '[dependencies]' }]);

  const tomlDep = tokenizeCodeLine('loco-rs = "0.13"', 'Cargo.toml');
  assert.ok(tomlDep.some((t) => t.kind === 'variable' && t.text === 'loco-rs '));
  assert.ok(tomlDep.some((t) => t.kind === 'string' && t.text === '"0.13"'));
});


