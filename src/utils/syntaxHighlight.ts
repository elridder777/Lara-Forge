export type TokenKind =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'variable'
  | 'type'
  | 'comment'
  | 'tag'
  | 'number';

export interface SyntaxToken {
  kind: TokenKind;
  text: string;
}

const PHP_KEYWORDS = new Set([
  'abstract',
  'and',
  'array',
  'as',
  'break',
  'callable',
  'case',
  'catch',
  'class',
  'clone',
  'const',
  'continue',
  'declare',
  'default',
  'do',
  'echo',
  'else',
  'elseif',
  'empty',
  'enum',
  'extends',
  'false',
  'final',
  'finally',
  'fn',
  'for',
  'foreach',
  'function',
  'if',
  'implements',
  'import',
  'include',
  'instanceof',
  'interface',
  'isset',
  'match',
  'namespace',
  'new',
  'null',
  'or',
  'private',
  'protected',
  'public',
  'readonly',
  'require',
  'return',
  'static',
  'switch',
  'throw',
  'trait',
  'true',
  'try',
  'use',
  'var',
  'void',
  'while',
  'yield',
  'export',
  'from',
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'DELETE',
  'ORDER',
  'BY',
]);

const LARAVEL_TYPES = new Set([
  'Route',
  'Request',
  'Response',
  'JsonResponse',
  'Model',
  'Controller',
  'FormRequest',
  'JsonResource',
  'Collection',
  'Schema',
  'Blueprint',
  'Migration',
  'DB',
  'Auth',
  'Gate',
  'Validator',
  'HasFactory',
  'HasApiTokens',
  'Notifiable',
  'Authenticatable',
  'User',
  'Order',
  'Product',
  'OrderController',
  'ProductController',
  'AuthController',
  'int',
  'string',
  'bool',
  'float',
  'array',
  'object',
  'mixed',
  'self',
  'parent',
]);

function pushMerged(tokens: SyntaxToken[], kind: TokenKind, text: string): void {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last && last.kind === kind) {
    last.text += text;
  } else {
    tokens.push({ kind, text });
  }
}

export function tokenizeCodeLine(line: string, filePath: string): SyntaxToken[] {
  if (!line) {
    return [{ kind: 'plain', text: '' }];
  }

  const lowerPath = filePath.toLowerCase();
  const isEnv = lowerPath.includes('.env');
  const isJson = lowerPath.endsWith('.json');
  const isBladeOrHtml = lowerPath.endsWith('.blade.php') || lowerPath.endsWith('.html');

  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = line.length;

  if (isEnv) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) {
      return [{ kind: 'comment', text: line }];
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex > 0) {
      pushMerged(tokens, 'variable', line.slice(0, eqIndex));
      pushMerged(tokens, 'plain', '=');
      const val = line.slice(eqIndex + 1);
      if (/^(true|false|null)$/i.test(val.trim())) {
        pushMerged(tokens, 'keyword', val);
      } else if (/^\d+$/.test(val.trim())) {
        pushMerged(tokens, 'number', val);
      } else {
        pushMerged(tokens, 'string', val);
      }
      return tokens;
    }
  }

  while (i < len) {
    // Line comments: // or #
    if (
      (line[i] === '/' && line[i + 1] === '/') ||
      (line[i] === '#' && !isBladeOrHtml)
    ) {
      pushMerged(tokens, 'comment', line.slice(i));
      break;
    }

    // Block comment fragment on single line /* ... */
    if (line[i] === '/' && line[i + 1] === '*') {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx !== -1) {
        pushMerged(tokens, 'comment', line.slice(i, endIdx + 2));
        i = endIdx + 2;
        continue;
      }
      pushMerged(tokens, 'comment', line.slice(i));
      break;
    }

    // PHP opening / closing tags
    if (line.startsWith('<?php', i)) {
      pushMerged(tokens, 'tag', '<?php');
      i += 5;
      continue;
    }
    if (line.startsWith('<?=', i)) {
      pushMerged(tokens, 'tag', '<?=');
      i += 3;
      continue;
    }
    if (line.startsWith('?>', i)) {
      pushMerged(tokens, 'tag', '?>');
      i += 2;
      continue;
    }

    // Blade directives (@if, @foreach, @extends, etc.) and {{ }}
    if (isBladeOrHtml && line[i] === '@') {
      const match = /^@[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (match) {
        pushMerged(tokens, 'keyword', match[0]);
        i += match[0].length;
        continue;
      }
    }

    // HTML tags in Blade/HTML files
    if (isBladeOrHtml && line[i] === '<') {
      const tagMatch = /^<\/?[A-Za-z0-9_-]+>?/.exec(line.slice(i));
      if (tagMatch) {
        pushMerged(tokens, 'tag', tagMatch[0]);
        i += tagMatch[0].length;
        continue;
      }
    }

    // Strings: '...' or "..."
    if (line[i] === '"' || line[i] === "'") {
      const quote = line[i];
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      const literal = line.slice(i, j);
      // JSON property keys ("name":)
      if (isJson && quote === '"' && /^\s*:/.test(line.slice(j))) {
        pushMerged(tokens, 'variable', literal);
      } else {
        pushMerged(tokens, 'string', literal);
      }
      i = j;
      continue;
    }

    // PHP variables ($request, $this, $validated)
    if (line[i] === '$') {
      const varMatch = /^\$[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (varMatch) {
        pushMerged(tokens, 'variable', varMatch[0]);
        i += varMatch[0].length;
        continue;
      }
    }

    // Numbers
    if (/\d/.test(line[i]) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]))) {
      const numMatch = /^\d+(\.\d+)?/.exec(line.slice(i));
      if (numMatch) {
        pushMerged(tokens, 'number', numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    // Identifiers, keywords, and Laravel class/type names
    if (/[A-Za-z_]/.test(line[i])) {
      const idMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (idMatch) {
        const word = idMatch[0];
        if (PHP_KEYWORDS.has(word)) {
          pushMerged(tokens, 'keyword', word);
        } else if (LARAVEL_TYPES.has(word) || /^[A-Z][A-Za-z0-9]+$/.test(word)) {
          pushMerged(tokens, 'type', word);
        } else {
          pushMerged(tokens, 'plain', word);
        }
        i += word.length;
        continue;
      }
    }

    pushMerged(tokens, 'plain', line[i]);
    i++;
  }

  return tokens;
}

export function tokenizeCodeLines(code: string, filePath: string): SyntaxToken[][] {
  return code.split('\n').map((line) => tokenizeCodeLine(line, filePath));
}
