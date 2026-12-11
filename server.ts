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
  laravelVersion?: string;
  phpVersion?: string;
  instruction?: string;
  targetPaths?: string[];
  files?: InputFile[];
}

interface DeepAuditRequestBody {
  projectName?: string;
  laravelVersion?: string;
  phpVersion?: string;
  files?: InputFile[];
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
    let score = 0;
    if (prioritySet.has(file.path)) score += 100;
    if (file.path === 'composer.json' || file.path === '.env.example') score += 50;
    if (file.path.startsWith('routes/')) score += 40;
    if (file.path.startsWith('app/Http/Controllers/')) score += 35;
    if (file.path.startsWith('app/Models/')) score += 30;
    if (file.path.startsWith('app/Http/Requests/') || file.path.startsWith('app/Http/Resources/')) score += 25;
    if (file.path.startsWith('database/migrations/')) score += 20;
    if (file.path.startsWith('config/')) score += 10;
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

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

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
        res.status(400).json({ error: 'No Laravel project files were provided.' });
        return;
      }

      const ai = getGeminiClient();
      const contextFiles = selectRelevantFiles(files, body.targetPaths ?? []);
      const fileInventory = files.map((f) => `- ${f.path}`).join('\n');
      const contextBundle = contextFiles
        .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`)
        .join('\n\n');

      const prompt = [
        `Project: ${body.projectName ?? 'laravel-app'}`,
        `Laravel constraint: ${body.laravelVersion ?? 'Unknown'}`,
        `PHP constraint: ${body.phpVersion ?? 'Unknown'}`,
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
          systemInstruction:
            'You are a Principal Laravel Architect. Inspect the provided Laravel codebase and generate clean, production-grade PHP/Laravel code updates and new feature files. Always follow PSR-12, Laravel 10/11 conventions, strict return types, FormRequest validation, Eloquent best practices (explicit $fillable, casts, eager loading), and parameterized queries. Return ONLY complete file contents for modified or newly created files (never return partial snippets or placeholders like "// ... existing code"). Set action to "update" if the path already exists in the file inventory, or "create" if it is a new file.',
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
                description: 'Follow-up artisan or composer commands the developer should run locally.',
              },
              changes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: {
                      type: Type.STRING,
                      description: 'Relative Laravel file path (e.g. app/Http/Controllers/OrderController.php).',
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
      const message = error instanceof Error ? error.message : 'Failed to generate Laravel updates.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/laravel/deep-audit', async (req: Request, res: Response) => {
    try {
      const body = req.body as DeepAuditRequestBody;
      const files = Array.isArray(body.files) ? body.files : [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No Laravel project files were provided.' });
        return;
      }

      const ai = getGeminiClient();
      const contextFiles = selectRelevantFiles(files);
      const contextBundle = contextFiles
        .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Project: ${body.projectName ?? 'laravel-app'} (Laravel ${body.laravelVersion ?? 'unknown'}, PHP ${body.phpVersion ?? 'unknown'})\n\n${contextBundle}`,
        config: {
          systemInstruction:
            'You are a Principal Laravel Architect conducting a codebase review. Identify 3 to 5 high-impact feature opportunities, security hardening steps, or Laravel modernization upgrades tailored specifically to the uploaded codebase. Return actionable recommendations with exact file paths and a ready-to-run implementation prompt.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              architectureSummary: {
                type: Type.STRING,
                description: '2-3 sentence summary of what this Laravel application does and its overall structure.',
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
