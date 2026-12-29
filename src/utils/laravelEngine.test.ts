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
import JSZip from 'jszip';
import {
  applyAgentFileDelete,
  applyAgentFileWrite,
  formatFileSize,
  parseSseChunk,
  revertAgentTurn,
  sanitizeAgentPath,
} from './agentState';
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

test('shouldSkipZipEntry preserves every file including vendor, target, lockfiles, and binaries', () => {
  assert.equal(shouldSkipZipEntry('vendor/laravel/framework/src/File.php'), false);
  assert.equal(shouldSkipZipEntry('node_modules/vite/index.js'), false);
  assert.equal(shouldSkipZipEntry('target/debug/acme'), false);
  assert.equal(shouldSkipZipEntry('.git/HEAD'), false);
  assert.equal(shouldSkipZipEntry('Cargo.lock'), false);
  assert.equal(shouldSkipZipEntry('composer.lock'), false);
  assert.equal(shouldSkipZipEntry('public/logo.png'), false);
  assert.equal(shouldSkipZipEntry('config/custom.xyz'), false);
  assert.equal(shouldSkipZipEntry('routes/api.php'), false);

  // Only empty paths or directory placeholders are skipped
  assert.equal(shouldSkipZipEntry(''), true);
  assert.equal(shouldSkipZipEntry('vendor/'), true);
});

test('classifyLaravelLayer maps files into accurate Laravel architectural layers', () => {
  assert.equal(classifyLaravelLayer('routes/api.php'), LaravelLayer.ROUTES);
  assert.equal(classifyLaravelLayer('app/Http/Controllers/OrderController.php'), LaravelLayer.CONTROLLERS);
  assert.equal(classifyLaravelLayer('app/Models/Order.php'), LaravelLayer.MODELS);
  assert.equal(classifyLaravelLayer('app/Http/Requests/StoreOrderRequest.php'), LaravelLayer.REQUESTS_MIDDLEWARE);
  assert.equal(classifyLaravelLayer('database/migrations/2025_01_01_create_orders.php'), LaravelLayer.MIGRATIONS);
  assert.equal(classifyLaravelLayer('tests/Feature/OrderTest.php'), LaravelLayer.TESTS);
  assert.equal(classifyLaravelLayer('vendor/laravel/framework/src/File.php'), LaravelLayer.DEPENDENCIES);
  assert.equal(classifyLaravelLayer('Cargo.lock'), LaravelLayer.DEPENDENCIES);
  assert.equal(classifyLaravelLayer('public/logo.png', true), LaravelLayer.ASSETS_BINARY);
});

test('parseLaravelZipBuffer preserves every single file including binaries and dependencies without skipping', async () => {
  const zip = new JSZip();
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
  zip.file('composer.json', JSON.stringify({ name: 'acme/full-archive', require: { 'laravel/framework': '^11.0', php: '^8.2' } }));
  zip.file('vendor/pkg/helper.php', '<?php $x = Model::all();');
  zip.file('node_modules/foo/index.js', 'module.exports = {};');
  zip.file('target/debug/bin', pngBytes);
  zip.file('composer.lock', '{"_readme": []}');
  zip.file('public/logo.png', pngBytes);
  zip.file('data/notes.customext', 'hello world');
  zip.file('.env.local', 'APP_ENV=local');

  const rawZip = await zip.generateAsync({ type: 'uint8array' });
  const parsed = await parseLaravelZipBuffer(rawZip);

  assert.equal(parsed.metadata.skippedEntries, 0);
  assert.equal(parsed.files.length, 8);
  assert.equal(parsed.metadata.binaryFiles, 2);
  assert.equal(parsed.metadata.dependencyFiles, 4);

  const logo = parsed.files.find((f) => f.path === 'public/logo.png');
  assert.ok(logo?.isBinary);
  assert.equal(logo?.mimeType, 'image/png');
  assert.deepEqual(logo?.binaryData, pngBytes);

  const custom = parsed.files.find((f) => f.path === 'data/notes.customext');
  assert.equal(custom?.content, 'hello world');

  // Static audit should ignore vendored helper.php
  const findings = analyzeLaravelProject(parsed.files, parsed.metadata);
  assert.equal(findings.some((f) => f.filePath.startsWith('vendor/')), false);

  // Roundtrip export keeps every single file including exact binary bytes
  const exported = await exportLaravelZipBlob(parsed.files);
  const reparsed = await parseLaravelZipBuffer(await exported.arrayBuffer());
  assert.equal(reparsed.files.length, 8);
  assert.equal(reparsed.metadata.skippedEntries, 0);
  assert.deepEqual(reparsed.files.find((f) => f.path === 'public/logo.png')?.binaryData, pngBytes);
});

test('sample Laravel zip parses cleanly, detects security/architecture findings, and roundtrips export', async () => {
  const bytes = await createSampleLaravelZipBytes();
  const parsed = await parseLaravelZipBuffer(bytes);

  assert.equal(parsed.metadata.projectName, 'acme/laravel-commerce-api');
  assert.equal(parsed.metadata.laravelVersion, '^10.10');
  assert.equal(parsed.metadata.counts.controllers, 2);
  assert.equal(parsed.metadata.counts.models, 3);
  assert.equal(parsed.metadata.skippedEntries, 0);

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
  assert.equal(shouldSkipZipEntry('target/debug/acme'), false);
  assert.equal(shouldSkipZipEntry('Cargo.lock'), false);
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
  assert.equal(parsed.metadata.skippedEntries, 0);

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

test('agentState helpers handle path sanitization, file writes, deletes, turn reverts, size formatting, and SSE parsing', () => {
  assert.equal(sanitizeAgentPath('/app/Models/User.php'), 'app/Models/User.php');
  assert.equal(sanitizeAgentPath('../etc/passwd'), null);
  assert.equal(sanitizeAgentPath('src/'), null);
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');

  const initial = [
    {
      path: 'routes/api.php',
      content: '<?php\n',
      originalContent: '<?php\n',
      layer: LaravelLayer.ROUTES,
      status: 'unchanged' as const,
      size: 6,
    },
  ];

  const writeRes = applyAgentFileWrite(initial, 'app/Services/Pay.php', '<?php class Pay {}');
  assert.equal(writeRes.action, 'create');
  assert.equal(writeRes.files.length, 2);

  const modRes = applyAgentFileWrite(writeRes.files, 'routes/api.php', '<?php // updated\n');
  assert.equal(modRes.action, 'update');
  assert.equal(modRes.files.find((f) => f.path === 'routes/api.php')?.status, 'modified');

  const delRes = applyAgentFileDelete(modRes.files, 'routes/api.php');
  assert.equal(delRes.files.length, 1);
  assert.equal(delRes.previous?.path, 'routes/api.php');

  const reverted = revertAgentTurn(delRes.files, {
    'app/Services/Pay.php': null,
    'routes/api.php': modRes.previous,
  });
  assert.equal(reverted.length, 1);
  assert.equal(reverted[0].path, 'routes/api.php');
  assert.equal(reverted[0].status, 'unchanged');

  const parsed = parseSseChunk(
    'event: tool_call\ndata: {"name":"read_file"}\n\nevent: done\ndata: {"ok":true}\n\nevent: partial\ndata: {"x":'
  );
  assert.equal(parsed.events.length, 2);
  assert.equal(parsed.events[0].event, 'tool_call');
  assert.equal(parsed.events[0].data, '{"name":"read_file"}');
  assert.equal(parsed.remainder, 'event: partial\ndata: {"x":');
});
