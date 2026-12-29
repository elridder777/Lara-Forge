import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface InputFile {
  path: string;
  content: string;
}

interface UpgradeRequestBody {
  projectName?: string;
  stack?: 'php-laravel' | 'rust-laravel' | 'hybrid';
  frameworkLabel?: string;
  laravelVersion?: string;
  phpVersion?: string;
  instruction?: string;
  targetPaths?: string[];
  files?: InputFile[];
}

interface DeepAuditRequestBody {
  projectName?: string;
  stack?: 'php-laravel' | 'rust-laravel' | 'hybrid';
  frameworkLabel?: string;
  laravelVersion?: string;
  phpVersion?: string;
  files?: InputFile[];
}

interface AgentWorkspaceFile {
  path: string;
  layer?: string;
  size?: number;
  isBinary?: boolean;
  content?: string;
}

interface AgentHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface AgentBuildRequestBody {
  projectName?: string;
  stack?: 'php-laravel' | 'rust-laravel' | 'hybrid';
  frameworkLabel?: string;
  laravelVersion?: string;
  phpVersion?: string;
  activeFilePath?: string | null;
  message?: string;
  history?: AgentHistoryTurn[];
  files?: AgentWorkspaceFile[];
}

function sanitizeWorkspacePath(rawPath: string): string | null {
  const normalized = String(rawPath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!normalized || normalized.endsWith('/')) return null;
  const parts = normalized.split('/');
  if (parts.some((p) => p === '..' || p === '')) return null;
  return normalized;
}

const AGENT_TOOLS = [
  {
    type: 'function' as const,
    name: 'list_files',
    description:
      'List files in the project archive (including dependencies, lockfiles, dotfiles, and binary assets). Optionally filter by substring or layer.',
    parameters: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          description: 'Optional case-insensitive path substring filter.',
        },
        layer: {
          type: 'string',
          description: 'Optional architectural layer name to filter by.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'search_code',
    description:
      'Search text files in the workspace for a case-insensitive substring and return matching file paths, line numbers, and snippets.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Text substring to search for across all text files.',
        },
        path_prefix: {
          type: 'string',
          description: 'Optional path prefix to narrow the search (e.g. "src/controllers/").',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'read_file',
    description:
      'Read the contents of any text file in the project. Supports optional 1-indexed start_line and end_line for very large files.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative path of the file to read.',
        },
        start_line: {
          type: 'integer',
          description: 'Optional 1-indexed starting line number.',
        },
        end_line: {
          type: 'integer',
          description: 'Optional 1-indexed ending line number.',
        },
      },
      required: ['path'],
    },
  },
  {
    type: 'function' as const,
    name: 'write_file',
    description:
      'Create a new file or completely replace an existing file in the live project workspace. Always write complete, production-ready code with no placeholders or omitted sections.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative file path to create or update.',
        },
        content: {
          type: 'string',
          description: 'Complete file contents to write.',
        },
        summary: {
          type: 'string',
          description: 'Brief 1-sentence description of what was written or changed.',
        },
      },
      required: ['path', 'content', 'summary'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_file',
    description: 'Delete an obsolete file from the project workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative path of the file to delete.',
        },
        reason: {
          type: 'string',
          description: 'Brief explanation for why this file should be removed.',
        },
      },
      required: ['path', 'reason'],
    },
  },
  {
    type: 'function' as const,
    name: 'suggest_commands',
    description:
      'Record recommended local CLI commands (composer, php artisan, cargo, npm) the developer should run after exporting.',
    parameters: {
      type: 'object',
      properties: {
        commands: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of terminal commands without leading "$ ".',
        },
      },
      required: ['commands'],
    },
  },
];

function getAgentSystemInstruction(body: AgentBuildRequestBody): string {
  const stackName = body.frameworkLabel ?? (body.stack === 'rust-laravel' ? 'Loco.rs / Rust' : 'Laravel');
  const stackGuidance =
    body.stack === 'rust-laravel'
      ? 'Follow idiomatic async Rust conventions (no .unwrap()/.expect() in handlers, propagate errors with ?, parameterized SQL via SeaORM/SQLx, validator DTOs, explicit CORS allow-lists, and async integration tests). Suggest cargo commands.'
      : body.stack === 'hybrid'
        ? 'Support both the PHP Laravel (PSR-12, FormRequests, Eloquent $fillable/casts, parameterized queries) and Rust (Result error propagation, parameterized SQL, validator) layers consistently. Suggest composer, artisan, and cargo commands as appropriate.'
        : 'Follow PSR-12 and Laravel 10/11 conventions (strict return types, FormRequest validation, explicit $fillable and casts(), eager loading, pagination, and parameterized queries). Suggest composer/artisan commands.';

  return [
    `You are LaraForge AI Builder, an autonomous senior software engineer working side-by-side inside the user's open ${stackName} project (${body.projectName ?? 'project'}).`,
    `Framework: ${stackName} ${body.laravelVersion ?? 'Unknown'} | Runtime: ${body.phpVersion ?? 'Unknown'}.`,
    body.activeFilePath ? `The user currently has this file open in the editor: ${body.activeFilePath}.` : '',
    'Every file in the uploaded archive is preserved in the workspace (including dependencies, lockfiles, dotfiles, and binary assets).',
    stackGuidance,
    'Workflow rules:',
    '- Always inspect relevant files using list_files, search_code, or read_file before editing them.',
    '- When implementing changes, call write_file with COMPLETE file contents (never leave placeholders or "// ... existing code").',
    '- You may create or update multiple coordinated files (routes, controllers, models, requests, migrations, tests, config) in one turn.',
    '- When local follow-up commands are helpful, call suggest_commands.',
    '- Keep your final summary concise, structured, and grounded strictly in the files you actually read or edited.',
  ]
    .filter(Boolean)
    .join('\n');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function selectRelevantFiles(files: InputFile[], targetPaths: string[] = []): InputFile[] {
  const prioritySet = new Set(targetPaths);
  const scored = files.map((file) => {
    const lower = file.path.toLowerCase();
    let score = 0;
    if (prioritySet.has(file.path)) score += 100;
    if (
      lower === 'composer.json' ||
      lower === 'cargo.toml' ||
      lower === '.env.example'
    ) {
      score += 50;
    }
    if (lower.startsWith('routes/') || lower === 'src/app.rs' || lower === 'src/routes.rs') {
      score += 40;
    }
    if (
      lower.startsWith('app/http/controllers/') ||
      lower.startsWith('src/controllers/') ||
      lower.startsWith('src/handlers/')
    ) {
      score += 35;
    }
    if (
      lower.startsWith('app/models/') ||
      lower.startsWith('src/models/') ||
      lower.startsWith('src/entities/')
    ) {
      score += 30;
    }
    if (
      lower.startsWith('app/http/requests/') ||
      lower.startsWith('app/http/resources/') ||
      lower.startsWith('src/middleware/') ||
      lower.startsWith('src/requests/')
    ) {
      score += 25;
    }
    if (
      lower.startsWith('database/migrations/') ||
      lower.startsWith('migration/src/') ||
      lower.startsWith('migrations/')
    ) {
      score += 20;
    }
    if (lower.startsWith('config/')) score += 10;
    return { file, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected: InputFile[] = [];
  let charBudget = 120_000;

  for (const item of scored) {
    const fileSize = item.file.content.length + item.file.path.length + 32;
    if (selected.length >= 35 || charBudget - fileSize < 0) {
      if (selected.length === 0) {
        selected.push({
          path: item.file.path,
          content: item.file.content.slice(0, 20_000),
        });
      }
      break;
    }
    selected.push(item.file);
    charBudget -= fileSize;
  }

  return selected;
}

function getUpgradeSystemInstruction(stack?: string, frameworkLabel?: string): string {
  if (stack === 'rust-laravel') {
    return `You are a Principal Rust Web Architect specializing in Laravel-inspired Rust frameworks (${frameworkLabel ?? 'Loco.rs / Axum / Actix Web'}). Inspect the provided Rust codebase and generate clean, idiomatic, production-grade Rust updates and new feature files. Avoid .unwrap()/.expect() in request handlers, use Result error propagation, parameterized SQL queries (SeaORM/SQLx), typed validation structs (validator), explicit CORS allow-lists, and async integration tests. For follow-up commands use cargo commands (e.g. cargo check, cargo test, cargo loco db migrate). Return ONLY complete file contents for modified or newly created files (never return partial snippets or placeholders). Set action to "update" if the path already exists in the file inventory, or "create" if it is a new file.`;
  }

  if (stack === 'hybrid') {
    return `You are a Principal Full-Stack Architect specializing in hybrid PHP Laravel and Rust (${frameworkLabel ?? 'Laravel + Rust'}) codebases. Generate clean, idiomatic PSR-12 PHP and safe async Rust code with strict typing, validation, parameterized queries, and proper error handling. Return ONLY complete file contents for modified or newly created files (never return partial snippets or placeholders). Set action to "update" if the path already exists in the file inventory, or "create" if it is a new file.`;
  }

  return 'You are a Principal Laravel Architect. Inspect the provided Laravel codebase and generate clean, production-grade PHP/Laravel code updates and new feature files. Always follow PSR-12, Laravel 10/11 conventions, strict return types, FormRequest validation, Eloquent best practices (explicit $fillable, casts, eager loading), and parameterized queries. Return ONLY complete file contents for modified or newly created files (never return partial snippets or placeholders like "// ... existing code"). Set action to "update" if the path already exists in the file inventory, or "create" if it is a new file.';
}

function getAuditSystemInstruction(stack?: string, frameworkLabel?: string): string {
  if (stack === 'rust-laravel') {
    return `You are a Principal Rust Web Architect reviewing a Laravel-inspired Rust application (${frameworkLabel ?? 'Loco.rs / Axum / Actix Web'}). Identify 3 to 5 high-impact feature opportunities, security hardening steps (removing panics/unwrap, parameterizing SQL, CORS tightening), performance improvements (pagination, pooling), or testing upgrades tailored specifically to the uploaded Rust codebase. Return actionable recommendations with exact file paths and a ready-to-run implementation prompt.`;
  }

  if (stack === 'hybrid') {
    return `You are a Principal Architect reviewing a hybrid PHP Laravel + Rust (${frameworkLabel ?? 'Laravel + Rust'}) application. Identify 3 to 5 high-impact security hardening, performance, architecture, or testing improvements across both the PHP and Rust layers. Return actionable recommendations with exact file paths and a ready-to-run implementation prompt.`;
  }

  return 'You are a Principal Laravel Architect conducting a codebase review. Identify 3 to 5 high-impact feature opportunities, security hardening steps, or Laravel modernization upgrades tailored specifically to the uploaded codebase. Return actionable recommendations with exact file paths and a ready-to-run implementation prompt.';
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/laravel/upgrade', async (req: Request, res: Response) => {
    try {
      const body = req.body as UpgradeRequestBody;
      const instruction = (body.instruction ?? '').trim();
      const files = Array.isArray(body.files) ? body.files : [];

      if (!instruction) {
        res.status(400).json({ error: 'Please describe the update or feature you want to add.' });
        return;
      }
      if (files.length === 0) {
        res.status(400).json({ error: 'No project files were provided.' });
        return;
      }

      const ai = getGeminiClient();
      const contextFiles = selectRelevantFiles(files, body.targetPaths ?? []);
      const fileInventory = files.map((f) => `- ${f.path}`).join('\n');
      const contextBundle = contextFiles
        .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`)
        .join('\n\n');

      const prompt = [
        `Project: ${body.projectName ?? 'project'}`,
        `Stack: ${body.stack ?? 'php-laravel'} (${body.frameworkLabel ?? 'Laravel'})`,
        `Framework version: ${body.laravelVersion ?? 'Unknown'}`,
        `Runtime constraint: ${body.phpVersion ?? 'Unknown'}`,
        '',
        'Full file inventory:',
        fileInventory,
        '',
        'Selected source files:',
        contextBundle,
        '',
        `Requested update or feature:\n${instruction}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: getUpgradeSystemInstruction(body.stack, body.frameworkLabel),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence overview of the changes implemented.',
              },
              highlights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Bullet list of concrete architectural or security improvements made.',
              },
              artisanCommands: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Follow-up artisan, composer, or cargo commands the developer should run locally.',
              },
              changes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: {
                      type: Type.STRING,
                      description: 'Relative file path (e.g. app/Http/Controllers/OrderController.php or src/controllers/orders.rs).',
                    },
                    action: {
                      type: Type.STRING,
                      description: 'Either "update" or "create".',
                    },
                    summary: {
                      type: Type.STRING,
                      description: 'Short description of what changed in this file.',
                    },
                    content: {
                      type: Type.STRING,
                      description: 'Complete, ready-to-save file contents.',
                    },
                  },
                  required: ['path', 'action', 'summary', 'content'],
                },
              },
            },
            required: ['summary', 'highlights', 'artisanCommands', 'changes'],
          },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'The model returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate project updates.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/laravel/deep-audit', async (req: Request, res: Response) => {
    try {
      const body = req.body as DeepAuditRequestBody;
      const files = Array.isArray(body.files) ? body.files : [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No project files were provided.' });
        return;
      }

      const ai = getGeminiClient();
      const contextFiles = selectRelevantFiles(files);
      const contextBundle = contextFiles
        .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Project: ${body.projectName ?? 'project'} (${body.frameworkLabel ?? 'Laravel'} ${body.laravelVersion ?? 'unknown'}, ${body.phpVersion ?? 'unknown'})\n\n${contextBundle}`,
        config: {
          systemInstruction: getAuditSystemInstruction(body.stack, body.frameworkLabel),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              architectureSummary: {
                type: Type.STRING,
                description: '2-3 sentence summary of what this application does and its overall structure.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    severity: {
                      type: Type.STRING,
                      description: 'One of CRITICAL, RECOMMENDED, or ENHANCEMENT.',
                    },
                    category: {
                      type: Type.STRING,
                      description: 'One of SECURITY, ARCHITECTURE, PERFORMANCE, UPGRADE, or TESTING.',
                    },
                    filePath: { type: Type.STRING },
                    description: { type: Type.STRING },
                    suggestedPrompt: { type: Type.STRING },
                  },
                  required: ['title', 'severity', 'category', 'filePath', 'description', 'suggestedPrompt'],
                },
              },
            },
            required: ['architectureSummary', 'recommendations'],
          },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'The model returned an empty audit response.' });
        return;
      }

      res.json(JSON.parse(rawText));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to run deep architecture review.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/agent/build', async (req: Request, res: Response) => {
    const body = req.body as AgentBuildRequestBody;
    const message = (body.message ?? '').trim();
    const rawFiles = Array.isArray(body.files) ? body.files : [];

    if (!message) {
      res.status(400).json({ error: 'Please enter a message for the AI Builder agent.' });
      return;
    }
    if (rawFiles.length === 0) {
      res.status(400).json({ error: 'No project files were provided.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const sendEvent = (event: string, payload: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const ai = getGeminiClient();

      // Mutable in-memory workspace snapshot for this agent turn
      const workspace = new Map<string, AgentWorkspaceFile>();
      for (const f of rawFiles) {
        const clean = sanitizeWorkspacePath(f.path);
        if (!clean) continue;
        workspace.set(clean, {
          path: clean,
          layer: f.layer ?? 'Root & Manifest',
          size: f.size ?? (f.content?.length ?? 0),
          isBinary: Boolean(f.isBinary),
          content: f.isBinary ? '' : (f.content ?? ''),
        });
      }

      const modifiedPaths = new Set<string>();
      const createdPaths = new Set<string>();
      const deletedPaths = new Set<string>();
      const collectedCommands = new Set<string>();

      const allPaths = Array.from(workspace.keys()).sort();
      const manifestPreview = allPaths
        .slice(0, 200)
        .map((p) => {
          const item = workspace.get(p)!;
          return `- ${p}${item.isBinary ? ' [binary]' : ''} (${item.size ?? 0} B)`;
        })
        .join('\n');
      const manifestNote =
        allPaths.length > 200
          ? `\n...and ${allPaths.length - 200} more files (use list_files / search_code to explore everything).`
          : '';

      const systemInstruction = getAgentSystemInstruction(body);

      const inputHistory: Array<Record<string, unknown>> = [];
      const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
      for (const turn of history) {
        if (!turn.text?.trim()) continue;
        if (turn.role === 'user') {
          inputHistory.push({
            type: 'user_input',
            content: [{ type: 'text', text: turn.text }],
          });
        } else {
          inputHistory.push({
            type: 'model_output',
            content: [{ type: 'text', text: turn.text }],
          });
        }
      }

      const userPrompt = [
        `Workspace inventory (${allPaths.length} total files, 0 skipped):`,
        manifestPreview + manifestNote,
        body.activeFilePath ? `\nCurrently open file in editor: ${body.activeFilePath}` : '',
        `\nUser request:\n${message}`,
      ]
        .filter(Boolean)
        .join('\n');

      inputHistory.push({
        type: 'user_input',
        content: [{ type: 'text', text: userPrompt }],
      });

      const MAX_ITERATIONS = 10;
      let finalText = '';
      let totalToolCalls = 0;

      for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
        if (clientClosed) break;

        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: inputHistory as Parameters<typeof ai.interactions.create>[0]['input'],
          system_instruction: systemInstruction,
          tools: AGENT_TOOLS,
          store: false,
        });

        const steps = interaction.steps ?? [];
        inputHistory.push(...(steps as Array<Record<string, unknown>>));

        for (const step of steps) {
          if (step.type === 'thought') {
            const thoughtText = Array.isArray(step.summary)
              ? step.summary
                  .filter((c): c is { type: 'text'; text: string } => c.type === 'text' && typeof c.text === 'string')
                  .map((c) => c.text)
                  .join('')
                  .trim()
              : '';
            if (thoughtText) {
              sendEvent('thought', { text: thoughtText.slice(0, 600) });
            }
          }
        }

        const functionCalls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        const turnOutputParts: string[] = [];
        for (const step of steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'text' && block.text) {
                turnOutputParts.push(block.text);
              }
            }
          }
        }
        const turnText = turnOutputParts.join('').trim();
        if (turnText) {
          finalText = turnText;
        }

        if (functionCalls.length === 0) {
          break;
        }

        const resultSteps: Array<Record<string, unknown>> = [];

        for (const call of functionCalls) {
          totalToolCalls += 1;
          const args = (call.arguments ?? {}) as Record<string, unknown>;
          const callId = call.id ?? `call-${iter}-${totalToolCalls}`;

          let argsSummary = '';
          if (call.name === 'read_file' || call.name === 'write_file' || call.name === 'delete_file') {
            argsSummary = String(args.path ?? '');
          } else if (call.name === 'search_code') {
            argsSummary = `"${String(args.query ?? '')}"`;
          } else if (call.name === 'list_files') {
            argsSummary = String(args.filter ?? args.layer ?? 'all files');
          } else if (call.name === 'suggest_commands') {
            const cmds = Array.isArray(args.commands) ? args.commands : [];
            argsSummary = `${cmds.length} command${cmds.length === 1 ? '' : 's'}`;
          }

          sendEvent('tool_call', { id: callId, name: call.name, argsSummary });

          let output: Record<string, unknown>;
          let resultSummary = 'Done';

          if (call.name === 'list_files') {
            const filter = typeof args.filter === 'string' ? args.filter.toLowerCase().trim() : '';
            const layer = typeof args.layer === 'string' ? args.layer.toLowerCase().trim() : '';
            const matches = Array.from(workspace.values())
              .filter((f) => {
                if (filter && !f.path.toLowerCase().includes(filter)) return false;
                if (layer && !(f.layer ?? '').toLowerCase().includes(layer)) return false;
                return true;
              })
              .sort((a, b) => a.path.localeCompare(b.path))
              .slice(0, 200)
              .map((f) => ({
                path: f.path,
                layer: f.layer,
                size: f.size,
                isBinary: Boolean(f.isBinary),
              }));
            output = { count: matches.length, files: matches };
            resultSummary = `${matches.length} file${matches.length === 1 ? '' : 's'}`;
          } else if (call.name === 'search_code') {
            const query = String(args.query ?? '').trim();
            const qLower = query.toLowerCase();
            const prefix =
              typeof args.path_prefix === 'string'
                ? args.path_prefix.replace(/^\/+/, '').toLowerCase()
                : '';
            const matches: Array<{ path: string; line: number; text: string }> = [];
            if (qLower) {
              for (const f of workspace.values()) {
                if (f.isBinary || !f.content) continue;
                if (prefix && !f.path.toLowerCase().startsWith(prefix)) continue;
                const lines = f.content.split(/\r?\n/);
                for (let idx = 0; idx < lines.length; idx++) {
                  if (lines[idx].toLowerCase().includes(qLower)) {
                    matches.push({
                      path: f.path,
                      line: idx + 1,
                      text: lines[idx].trim().slice(0, 200),
                    });
                    if (matches.length >= 60) break;
                  }
                }
                if (matches.length >= 60) break;
              }
            }
            output = { query, matches };
            resultSummary = `${matches.length} match${matches.length === 1 ? '' : 'es'}`;
          } else if (call.name === 'read_file') {
            const cleanPath = sanitizeWorkspacePath(String(args.path ?? ''));
            const found = cleanPath ? workspace.get(cleanPath) : undefined;
            if (!found) {
              output = { error: `File not found: ${String(args.path ?? '')}` };
              resultSummary = 'Not found';
            } else if (found.isBinary) {
              output = {
                path: found.path,
                isBinary: true,
                size: found.size ?? 0,
                message: 'Binary file — preserved unchanged in the archive.',
              };
              resultSummary = 'Binary asset';
            } else {
              const allLines = (found.content ?? '').split(/\r?\n/);
              const start =
                typeof args.start_line === 'number' && args.start_line >= 1
                  ? Math.floor(args.start_line)
                  : 1;
              const end =
                typeof args.end_line === 'number' && args.end_line >= start
                  ? Math.min(Math.floor(args.end_line), allLines.length)
                  : allLines.length;
              const sliceText = allLines.slice(start - 1, end).join('\n').slice(0, 120_000);
              output = {
                path: found.path,
                totalLines: allLines.length,
                startLine: start,
                endLine: end,
                content: sliceText,
              };
              resultSummary = `${allLines.length} lines`;
            }
          } else if (call.name === 'write_file') {
            const cleanPath = sanitizeWorkspacePath(String(args.path ?? ''));
            const content = typeof args.content === 'string' ? args.content : '';
            const summary = typeof args.summary === 'string' ? args.summary : 'Updated file';
            if (!cleanPath) {
              output = { error: `Invalid file path: ${String(args.path ?? '')}` };
              resultSummary = 'Invalid path';
            } else {
              const existed = workspace.has(cleanPath);
              const action: 'create' | 'update' = existed ? 'update' : 'create';
              workspace.set(cleanPath, {
                path: cleanPath,
                layer: workspace.get(cleanPath)?.layer ?? 'Root & Manifest',
                size: content.length,
                isBinary: false,
                content,
              });
              deletedPaths.delete(cleanPath);
              if (action === 'create') createdPaths.add(cleanPath);
              else modifiedPaths.add(cleanPath);

              sendEvent('file_write', { path: cleanPath, action, content, summary });
              output = { status: 'ok', path: cleanPath, action, bytes: content.length };
              resultSummary = action === 'create' ? 'Created' : 'Updated';
            }
          } else if (call.name === 'delete_file') {
            const cleanPath = sanitizeWorkspacePath(String(args.path ?? ''));
            const reason = typeof args.reason === 'string' ? args.reason : 'Removed obsolete file';
            if (!cleanPath || !workspace.has(cleanPath)) {
              output = { error: `File not found: ${String(args.path ?? '')}` };
              resultSummary = 'Not found';
            } else {
              workspace.delete(cleanPath);
              createdPaths.delete(cleanPath);
              modifiedPaths.delete(cleanPath);
              deletedPaths.add(cleanPath);
              sendEvent('file_delete', { path: cleanPath, summary: reason });
              output = { status: 'ok', deleted: cleanPath };
              resultSummary = 'Deleted';
            }
          } else if (call.name === 'suggest_commands') {
            const cmds = Array.isArray(args.commands)
              ? args.commands
                  .map((c) => String(c).trim().replace(/^\$\s*/, ''))
                  .filter(Boolean)
              : [];
            cmds.forEach((c) => collectedCommands.add(c));
            if (cmds.length > 0) {
              sendEvent('commands', { commands: cmds });
            }
            output = { status: 'ok', recorded: cmds.length };
            resultSummary = `${cmds.length} recorded`;
          } else {
            output = { error: `Unknown tool: ${call.name}` };
            resultSummary = 'Unknown tool';
          }

          sendEvent('tool_result', { callId, name: call.name, summary: resultSummary });

          resultSteps.push({
            type: 'function_result',
            call_id: callId,
            name: call.name,
            result: JSON.stringify(output),
          });
        }

        inputHistory.push(...resultSteps);
      }

      if (finalText) {
        sendEvent('message', { text: finalText });
      }

      sendEvent('done', {
        modifiedPaths: Array.from(modifiedPaths),
        createdPaths: Array.from(createdPaths),
        deletedPaths: Array.from(deletedPaths),
        commands: Array.from(collectedCommands),
        stepsCount: totalToolCalls,
      });
      res.end();
    } catch (error) {
      const errMessage =
        error instanceof Error ? error.message : 'AI Builder agent encountered an error.';
      sendEvent('error', { message: errMessage });
      res.end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LaraForge server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
