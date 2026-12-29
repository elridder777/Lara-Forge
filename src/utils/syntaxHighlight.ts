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

const RUST_KEYWORDS = new Set([
  'as',
  'async',
  'await',
  'break',
  'const',
  'continue',
  'crate',
  'dyn',
  'else',
  'enum',
  'extern',
  'false',
  'fn',
  'for',
  'if',
  'impl',
  'in',
  'let',
  'loop',
  'match',
  'mod',
  'move',
  'mut',
  'pub',
  'ref',
  'return',
  'self',
  'static',
  'struct',
  'super',
  'trait',
  'true',
  'type',
  'unsafe',
  'use',
  'where',
  'while',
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

const RUST_TYPES = new Set([
  'String',
  'Vec',
  'Option',
  'Result',
  'Ok',
  'Err',
  'Some',
  'None',
  'Self',
  'Box',
  'Arc',
  'AppContext',
  'Routes',
  'Router',
  'State',
  'Json',
  'Path',
  'Query',
  'StatusCode',
  'IntoResponse',
  'ActiveModel',
  'Entity',
  'Model',
  'Column',
  'DbErr',
  'DatabaseConnection',
  'SchemaManager',
  'Table',
  'ColumnDef',
  'MigrationTrait',
  'bool',
  'char',
  'str',
  'i8',
  'i16',
  'i32',
  'i64',
  'i128',
  'isize',
  'u8',
  'u16',
  'u32',
  'u64',
  'u128',
  'usize',
  'f32',
  'f64',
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

function tokenizeRustLine(line: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    // Line comments (//, ///, //!)
    if (line[i] === '/' && line[i + 1] === '/') {
      pushMerged(tokens, 'comment', line.slice(i));
      break;
    }

    // Inline block comments /* ... */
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

    // Rust attributes #[derive(...)] / #![allow(...)]
    if (line[i] === '#' && (line[i + 1] === '[' || (line[i + 1] === '!' && line[i + 2] === '['))) {
      const closeIdx = line.indexOf(']', i);
      if (closeIdx !== -1) {
        pushMerged(tokens, 'tag', line.slice(i, closeIdx + 1));
        i = closeIdx + 1;
        continue;
      }
      pushMerged(tokens, 'tag', line.slice(i));
      break;
    }

    // Strings: "..."
    if (line[i] === '"') {
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      pushMerged(tokens, 'string', line.slice(i, j));
      i = j;
      continue;
    }

    // Lifetimes ('a, 'static) or char literals ('x')
    if (line[i] === "'") {
      const charMatch = /^'(\\.|[^'\\])'/.exec(line.slice(i));
      if (charMatch) {
        pushMerged(tokens, 'string', charMatch[0]);
        i += charMatch[0].length;
        continue;
      }
      const lifeMatch = /^'[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (lifeMatch) {
        pushMerged(tokens, 'variable', lifeMatch[0]);
        i += lifeMatch[0].length;
        continue;
      }
    }

    // Numbers
    if (/\d/.test(line[i]) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]))) {
      const numMatch = /^\d+(\.\d+)?(_?(i|u|f)\d+|_?usize|_?isize)?/.exec(line.slice(i));
      if (numMatch) {
        pushMerged(tokens, 'number', numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    // Identifiers, macros (format!, println!), keywords, and types
    if (/[A-Za-z_]/.test(line[i])) {
      const idMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (idMatch) {
        const word = idMatch[0];
        if (line[i + word.length] === '!') {
          pushMerged(tokens, 'tag', `${word}!`);
          i += word.length + 1;
          continue;
        }
        if (RUST_KEYWORDS.has(word)) {
          pushMerged(tokens, 'keyword', word);
        } else if (RUST_TYPES.has(word) || /^[A-Z][A-Za-z0-9]+$/.test(word)) {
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

function tokenizeTomlLine(line: string): SyntaxToken[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return [{ kind: 'comment', text: line }];
  }
  if (/^\[.+\]$/.test(trimmed)) {
    return [{ kind: 'tag', text: line }];
  }

  const tokens: SyntaxToken[] = [];
  const eqIndex = line.indexOf('=');
  if (eqIndex > 0) {
    pushMerged(tokens, 'variable', line.slice(0, eqIndex));
    pushMerged(tokens, 'plain', '=');
    const rest = line.slice(eqIndex + 1);
    let i = 0;
    while (i < rest.length) {
      if (rest[i] === '#') {
        pushMerged(tokens, 'comment', rest.slice(i));
        break;
      }
      if (rest[i] === '"' || rest[i] === "'") {
        const quote = rest[i];
        let j = i + 1;
        while (j < rest.length && rest[j] !== quote) {
          j++;
        }
        if (j < rest.length) j++;
        pushMerged(tokens, 'string', rest.slice(i, j));
        i = j;
        continue;
      }
      if (/\d/.test(rest[i]) && (i === 0 || !/[A-Za-z_]/.test(rest[i - 1]))) {
        const numMatch = /^\d+(\.\d+)?/.exec(rest.slice(i));
        if (numMatch) {
          pushMerged(tokens, 'number', numMatch[0]);
          i += numMatch[0].length;
          continue;
        }
      }
      if (/^(true|false)\b/.test(rest.slice(i))) {
        const boolMatch = /^(true|false)/.exec(rest.slice(i));
        if (boolMatch) {
          pushMerged(tokens, 'keyword', boolMatch[0]);
          i += boolMatch[0].length;
          continue;
        }
      }
      pushMerged(tokens, 'plain', rest[i]);
      i++;
    }
    return tokens;
  }

  return [{ kind: 'plain', text: line }];
}

export function tokenizeCodeLine(line: string, filePath: string): SyntaxToken[] {
  if (!line) {
    return [{ kind: 'plain', text: '' }];
  }

  const lowerPath = filePath.toLowerCase();
  if (lowerPath.endsWith('.rs')) {
    return tokenizeRustLine(line);
  }
  if (lowerPath.endsWith('.toml')) {
    return tokenizeTomlLine(line);
  }

  const isEnv = lowerPath.includes('.env');
  const isJson = lowerPath.endsWith('.json');
  const isBladeOrHtml =
    lowerPath.endsWith('.blade.php') ||
    lowerPath.endsWith('.html') ||
    lowerPath.endsWith('.tera');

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

    // Blade directives (@if, @foreach, @extends, etc.)
    if (isBladeOrHtml && line[i] === '@') {
      const match = /^@[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (match) {
        pushMerged(tokens, 'keyword', match[0]);
        i += match[0].length;
        continue;
      }
    }

    // HTML tags in Blade/HTML/Tera files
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
