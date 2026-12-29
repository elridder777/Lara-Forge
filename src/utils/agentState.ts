import { LaravelFile } from '../types/laravel';
import { classifyLaravelLayer, inferMimeType } from './laravelParser';

export interface ParsedSseEvent {
  event: string;
  data: string;
}

export function sanitizeAgentPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.endsWith('/')) {
    return null;
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..' || seg === '')) {
    return null;
  }
  return normalized;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function applyAgentFileWrite(
  files: LaravelFile[],
  rawPath: string,
  content: string
): { files: LaravelFile[]; path: string; action: 'create' | 'update'; previous: LaravelFile | null } {
  const cleanPath = sanitizeAgentPath(rawPath);
  if (!cleanPath) {
    throw new Error(`Invalid file path: ${rawPath}`);
  }

  const existing = files.find((f) => f.path === cleanPath) ?? null;
  const previous = existing ? { ...existing } : null;

  if (existing) {
    const nextStatus =
      existing.status === 'added'
        ? 'added'
        : !existing.isBinary && content === existing.originalContent
          ? 'unchanged'
          : 'modified';
    const updated: LaravelFile = {
      ...existing,
      content,
      isBinary: false,
      binaryData: undefined,
      mimeType: inferMimeType(cleanPath, false),
      layer: classifyLaravelLayer(cleanPath, false),
      status: nextStatus,
      size: content.length,
    };
    const nextFiles = files.map((f) => (f.path === cleanPath ? updated : f));
    return { files: nextFiles, path: cleanPath, action: 'update', previous };
  }

  const created: LaravelFile = {
    path: cleanPath,
    content,
    originalContent: '',
    layer: classifyLaravelLayer(cleanPath, false),
    status: 'added',
    size: content.length,
    isBinary: false,
    mimeType: inferMimeType(cleanPath, false),
  };
  const nextFiles = [...files, created].sort((a, b) => a.path.localeCompare(b.path));
  return { files: nextFiles, path: cleanPath, action: 'create', previous: null };
}

export function applyAgentFileDelete(
  files: LaravelFile[],
  rawPath: string
): { files: LaravelFile[]; path: string; previous: LaravelFile | null } {
  const cleanPath = sanitizeAgentPath(rawPath);
  if (!cleanPath) {
    return { files, path: rawPath, previous: null };
  }
  const existing = files.find((f) => f.path === cleanPath) ?? null;
  if (!existing) {
    return { files, path: cleanPath, previous: null };
  }
  return {
    files: files.filter((f) => f.path !== cleanPath),
    path: cleanPath,
    previous: { ...existing },
  };
}

export function revertAgentTurn(
  files: LaravelFile[],
  snapshots: Record<string, LaravelFile | null>
): LaravelFile[] {
  const map = new Map(files.map((f) => [f.path, f]));
  for (const [path, previous] of Object.entries(snapshots)) {
    if (previous === null) {
      map.delete(path);
    } else {
      map.set(path, { ...previous });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.path.localeCompare(b.path));
}

export function parseSseChunk(buffer: string): {
  events: ParsedSseEvent[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join('\n') });
    }
  }

  return { events, remainder };
}
