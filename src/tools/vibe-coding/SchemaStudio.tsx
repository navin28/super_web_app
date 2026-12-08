import { useMemo, useState } from 'react';
import { AlertCircle, Braces, CheckCircle2, RotateCcw } from 'lucide-react';
import { CopyButton, DownloadButton, SplitPaneEditor } from '@/components/ui';
import { cn } from '@/lib/cn';

const SAMPLE_JSON = `{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "createdAt": "2026-12-08T10:15:30Z",
  "user": {
    "id": 42,
    "email": "dev@localforge.app",
    "website": "https://localforge.app",
    "isPro": true,
    "nickname": null
  },
  "tasks": [
    {
      "title": "Build Phase 1 tools",
      "priority": 1,
      "tags": ["vibe-coding", "wasm"],
      "estimatedHours": 2.5
    },
    {
      "title": "Write unit tests",
      "priority": 2,
      "tags": ["qa"],
      "assignee": "alice"
    }
  ]
}`;

type OutputTarget = 'json-schema' | 'typescript' | 'zod' | 'pydantic';

type InferredType =
  | { kind: 'null' }
  | { kind: 'boolean' }
  | { kind: 'integer' }
  | { kind: 'number' }
  | { kind: 'string'; format?: 'email' | 'uri' | 'date-time' | 'uuid' }
  | { kind: 'array'; item: InferredType }
  | { kind: 'object'; fields: Record<string, { type: InferredType; optional: boolean }> }
  | { kind: 'union'; variants: InferredType[] };

function detectStringFormat(val: string): 'email' | 'uri' | 'date-time' | 'uuid' | undefined {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)) {
    return 'uuid';
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(val)) {
    return 'date-time';
  }
  if (/^https?:\/\/\S+$/i.test(val)) {
    return 'uri';
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
    return 'email';
  }
  return undefined;
}

function mergeTypes(a: InferredType, b: InferredType): InferredType {
  if (a.kind === b.kind) {
    if (a.kind === 'string' && b.kind === 'string') {
      return { kind: 'string', format: a.format === b.format ? a.format : undefined };
    }
    if (a.kind === 'array' && b.kind === 'array') {
      return { kind: 'array', item: mergeTypes(a.item, b.item) };
    }
    if (a.kind === 'object' && b.kind === 'object') {
      const allKeys = new Set([...Object.keys(a.fields), ...Object.keys(b.fields)]);
      const merged: Record<string, { type: InferredType; optional: boolean }> = {};
      for (const key of allKeys) {
        const fa = a.fields[key];
        const fb = b.fields[key];
        if (fa && fb) {
          merged[key] = {
            type: mergeTypes(fa.type, fb.type),
            optional: fa.optional || fb.optional,
          };
        } else {
          const present = (fa ?? fb)!;
          merged[key] = { type: present.type, optional: true };
        }
      }
      return { kind: 'object', fields: merged };
    }
    if (a.kind === 'union' && b.kind === 'union') {
      return b.variants.reduce((acc, v) => mergeTypes(acc, v), a as InferredType);
    }
    return a;
  }

  if (
    (a.kind === 'integer' && b.kind === 'number') ||
    (a.kind === 'number' && b.kind === 'integer')
  ) {
    return { kind: 'number' };
  }

  const variantsA = a.kind === 'union' ? a.variants : [a];
  const variantsB = b.kind === 'union' ? b.variants : [b];
  const combined: InferredType[] = [...variantsA];

  for (const vb of variantsB) {
    const existingIdx = combined.findIndex((va) => va.kind === vb.kind);
    if (existingIdx >= 0) {
      combined[existingIdx] = mergeTypes(combined[existingIdx], vb);
    } else {
      combined.push(vb);
    }
  }

  return combined.length === 1 ? combined[0] : { kind: 'union', variants: combined };
}

function inferType(value: unknown): InferredType {
  if (value === null || value === undefined) return { kind: 'null' };
  if (typeof value === 'boolean') return { kind: 'boolean' };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { kind: 'integer' } : { kind: 'number' };
  }
  if (typeof value === 'string') {
    return { kind: 'string', format: detectStringFormat(value) };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: 'array', item: { kind: 'string' } };
    let itemType = inferType(value[0]);
    for (let i = 1; i < value.length; i++) {
      itemType = mergeTypes(itemType, inferType(value[i]));
    }
    return { kind: 'array', item: itemType };
  }
  if (typeof value === 'object') {
    const fields: Record<string, { type: InferredType; optional: boolean }> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      fields[k] = { type: inferType(v), optional: false };
    }
    return { kind: 'object', fields };
  }
  return { kind: 'string' };
}

function toPascalCase(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return cleaned || 'RootModel';
}

function toSnakeCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .toLowerCase();
}

function isValidIdent(key: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key);
}

// 1. JSON Schema Generator
function toJsonSchemaNode(
  node: InferredType,
  strict: boolean,
  allRequired: boolean
): Record<string, unknown> {
  switch (node.kind) {
    case 'null':
      return { type: 'null' };
    case 'boolean':
      return { type: 'boolean' };
    case 'integer':
      return { type: 'integer' };
    case 'number':
      return { type: 'number' };
    case 'string':
      return node.format ? { type: 'string', format: node.format } : { type: 'string' };
    case 'array':
      return { type: 'array', items: toJsonSchemaNode(node.item, strict, allRequired) };
    case 'object': {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [key, field] of Object.entries(node.fields)) {
        properties[key] = toJsonSchemaNode(field.type, strict, allRequired);
        if (allRequired || !field.optional) {
          required.push(key);
        }
      }
      const schema: Record<string, unknown> = {
        type: 'object',
        properties,
        required,
      };
      if (strict) schema.additionalProperties = false;
      return schema;
    }
    case 'union':
      return {
        anyOf: node.variants.map((v) => toJsonSchemaNode(v, strict, allRequired)),
      };
  }
}

function generateJsonSchema(
  root: InferredType,
  rootName: string,
  strict: boolean,
  allRequired: boolean
): string {
  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: toPascalCase(rootName),
    ...toJsonSchemaNode(root, strict, allRequired),
  };
  return JSON.stringify(schema, null, 2);
}

// 2. TypeScript Generator
function generateTypeScript(
  root: InferredType,
  rootName: string,
  allRequired: boolean
): string {
  const declarations: string[] = [];
  const usedNames = new Set<string>();

  const uniqueName = (hint: string) => {
    const base = toPascalCase(hint);
    let candidate = base;
    let i = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}${i++}`;
    }
    usedNames.add(candidate);
    return candidate;
  };

  const renderType = (node: InferredType, hint: string): string => {
    switch (node.kind) {
      case 'null':
        return 'null';
      case 'boolean':
        return 'boolean';
      case 'integer':
      case 'number':
        return 'number';
      case 'string':
        return 'string';
      case 'array': {
        const inner = renderType(node.item, hint.replace(/s$/i, '') || 'Item');
        return inner.includes('|') ? `Array<${inner}>` : `${inner}[]`;
      }
      case 'union':
        return node.variants.map((v) => renderType(v, hint)).join(' | ');
      case 'object': {
        const ifaceName = uniqueName(hint);
        const lines: string[] = [`export interface ${ifaceName} {`];
        for (const [key, field] of Object.entries(node.fields)) {
          const prop = isValidIdent(key) ? key : JSON.stringify(key);
          const opt = !allRequired && field.optional ? '?' : '';
          const t = renderType(field.type, key);
          lines.push(`  ${prop}${opt}: ${t};`);
        }
        lines.push('}');
        declarations.push(lines.join('\n'));
        return ifaceName;
      }
    }
  };

  if (root.kind === 'object') {
    renderType(root, rootName);
    return declarations.reverse().join('\n\n');
  }

  const rootType = renderType(root, rootName);
  const tail = `export type ${toPascalCase(rootName)} = ${rootType};`;
  return [...declarations.reverse(), tail].join('\n\n');
}

// 3. Zod Generator
function generateZod(
  root: InferredType,
  rootName: string,
  strict: boolean,
  allRequired: boolean
): string {
  const renderZod = (node: InferredType, indent = 0): string => {
    const pad = '  '.repeat(indent);
    const nextPad = '  '.repeat(indent + 1);

    switch (node.kind) {
      case 'null':
        return 'z.null()';
      case 'boolean':
        return 'z.boolean()';
      case 'integer':
        return 'z.number().int()';
      case 'number':
        return 'z.number()';
      case 'string':
        if (node.format === 'email') return 'z.string().email()';
        if (node.format === 'uri') return 'z.string().url()';
        if (node.format === 'uuid') return 'z.string().uuid()';
        if (node.format === 'date-time') return 'z.string().datetime()';
        return 'z.string()';
      case 'array':
        return `z.array(${renderZod(node.item, indent)})`;
      case 'union': {
        const nonNull = node.variants.filter((v) => v.kind !== 'null');
        const hasNull = nonNull.length !== node.variants.length;
        if (hasNull && nonNull.length === 1) {
          return `${renderZod(nonNull[0], indent)}.nullable()`;
        }
        return `z.union([${node.variants.map((v) => renderZod(v, indent)).join(', ')}])`;
      }
      case 'object': {
        const entries = Object.entries(node.fields);
        if (entries.length === 0) return strict ? 'z.object({}).strict()' : 'z.object({})';
        const lines = entries.map(([key, field]) => {
          const prop = isValidIdent(key) ? key : JSON.stringify(key);
          const opt = !allRequired && field.optional ? '.optional()' : '';
          return `${nextPad}${prop}: ${renderZod(field.type, indent + 1)}${opt},`;
        });
        const suffix = strict ? '.strict()' : '';
        return `z.object({\n${lines.join('\n')}\n${pad}})${suffix}`;
      }
    }
  };

  const pascal = toPascalCase(rootName);
  return [
    `import { z } from 'zod';`,
    ``,
    `export const ${pascal}Schema = ${renderZod(root, 0)};`,
    ``,
    `export type ${pascal} = z.infer<typeof ${pascal}Schema>;`,
  ].join('\n');
}

// 4. Pydantic v2 Generator
function generatePydantic(
  root: InferredType,
  rootName: string,
  strict: boolean,
  allRequired: boolean
): string {
  const models: string[] = [];
  const usedNames = new Set<string>();
  let usesDatetime = false;
  let usesField = false;

  const uniqueName = (hint: string) => {
    const base = toPascalCase(hint);
    let candidate = base;
    let i = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}${i++}`;
    }
    usedNames.add(candidate);
    return candidate;
  };

  const renderPyType = (node: InferredType, hint: string): string => {
    switch (node.kind) {
      case 'null':
        return 'None';
      case 'boolean':
        return 'bool';
      case 'integer':
        return 'int';
      case 'number':
        return 'float';
      case 'string':
        if (node.format === 'date-time') {
          usesDatetime = true;
          return 'datetime';
        }
        return 'str';
      case 'array':
        return `list[${renderPyType(node.item, hint.replace(/s$/i, '') || 'Item')}]`;
      case 'union':
        return node.variants.map((v) => renderPyType(v, hint)).join(' | ');
      case 'object': {
        const className = uniqueName(hint);
        const lines: string[] = [`class ${className}(BaseModel):`];
        if (strict) {
          lines.push(`    model_config = ConfigDict(extra="forbid")`);
          lines.push('');
        }
        const entries = Object.entries(node.fields);
        if (entries.length === 0) {
          lines.push('    pass');
        } else {
          for (const [key, field] of entries) {
            const snake = toSnakeCase(key);
            const needsAlias = snake !== key;
            const pyType = renderPyType(field.type, key);
            const isOptional = !allRequired && field.optional;
            const typeExpr = isOptional && !pyType.includes('None') ? `${pyType} | None` : pyType;

            if (needsAlias) {
              usesField = true;
              const defVal = isOptional ? 'None, ' : '';
              lines.push(`    ${snake}: ${typeExpr} = Field(${defVal}alias="${key}")`);
            } else if (isOptional) {
              lines.push(`    ${snake}: ${typeExpr} = None`);
            } else {
              lines.push(`    ${snake}: ${typeExpr}`);
            }
          }
        }
        models.push(lines.join('\n'));
        return className;
      }
    }
  };

  if (root.kind === 'object') {
    renderPyType(root, rootName);
  } else {
    const t = renderPyType(root, rootName);
    models.push(`${toPascalCase(rootName)} = ${t}`);
  }

  const imports: string[] = [];
  if (usesDatetime) imports.push('from datetime import datetime');
  const pydanticImports = ['BaseModel'];
  if (strict) pydanticImports.push('ConfigDict');
  if (usesField) pydanticImports.push('Field');
  imports.push(`from pydantic import ${pydanticImports.join(', ')}`);

  return `${imports.join('\n')}\n\n\n${models.join('\n\n\n')}`;
}

export default function SchemaStudio() {
  const [jsonInput, setJsonInput] = useState(SAMPLE_JSON);
  const [target, setTarget] = useState<OutputTarget>('json-schema');
  const [rootName, setRootName] = useState('StructuredResponse');
  const [strictMode, setStrictMode] = useState(true);
  const [allRequired, setAllRequired] = useState(false);

  const result = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(jsonInput);
      const ast = inferType(parsed);
      let code = '';
      if (target === 'json-schema') {
        code = generateJsonSchema(ast, rootName, strictMode, allRequired);
      } else if (target === 'typescript') {
        code = generateTypeScript(ast, rootName, allRequired);
      } else if (target === 'zod') {
        code = generateZod(ast, rootName, strictMode, allRequired);
      } else {
        code = generatePydantic(ast, rootName, strictMode, allRequired);
      }
      return { valid: true as const, code, error: '' };
    } catch (err) {
      return {
        valid: false as const,
        code: '',
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [jsonInput, target, rootName, strictMode, allRequired]);

  const formatInputJson = () => {
    try {
      setJsonInput(JSON.stringify(JSON.parse(jsonInput), null, 2));
    } catch {
      // Keep invalid input untouched so user can fix it
    }
  };

  const targetMeta: Record<OutputTarget, { label: string; ext: string; mime: string }> = {
    'json-schema': { label: 'JSON Schema', ext: 'schema.json', mime: 'application/json' },
    typescript: { label: 'TypeScript', ext: 'types.ts', mime: 'text/typescript' },
    zod: { label: 'Zod', ext: 'schema.ts', mime: 'text/typescript' },
    pydantic: { label: 'Pydantic v2', ext: 'models.py', mime: 'text/x-python' },
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          {(Object.keys(targetMeta) as OutputTarget[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTarget(key)}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-colors',
                target === key
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              {targetMeta[key].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
            <span>Root Name:</span>
            <input
              type="text"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              className="w-36 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={strictMode}
              onChange={(e) => setStrictMode(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Strict mode</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={allRequired}
              onChange={(e) => setAllRequired(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>All required</span>
          </label>
        </div>
      </div>

      {/* Validation Status Banner */}
      {!result.valid && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="font-mono">{result.error}</span>
        </div>
      )}

      {/* Split Pane */}
      <SplitPaneEditor
        minHeightClass="min-h-[480px]"
        leftTitle="Sample JSON Payload"
        leftSubtitle={result.valid ? 'valid JSON' : 'syntax error'}
        leftValue={jsonInput}
        onLeftChange={setJsonInput}
        leftPlaceholder='Paste any sample JSON object or array, e.g. { "status": "ok" }'
        leftActions={
          <>
            <button
              type="button"
              onClick={formatInputJson}
              disabled={!result.valid}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Braces className="h-3.5 w-3.5" />
              <span>Format</span>
            </button>
            <button
              type="button"
              onClick={() => setJsonInput(SAMPLE_JSON)}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sample</span>
            </button>
          </>
        }
        rightTitle={`Generated ${targetMeta[target].label}`}
        rightSubtitle={
          result.valid ? (strictMode ? 'strict' : 'standard') : 'waiting for valid JSON'
        }
        rightValue={result.code}
        rightReadOnly
        rightActions={
          <>
            {result.valid && (
              <span className="hidden items-center gap-1 text-[11px] text-emerald-600 sm:inline-flex dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ready
              </span>
            )}
            <CopyButton
              value={result.code}
              disabled={!result.valid}
              toastMessage={`Copied ${targetMeta[target].label}`}
            />
            <DownloadButton
              content={result.code}
              filename={`${toSnakeCase(rootName || 'schema')}.${targetMeta[target].ext}`}
              mimeType={`${targetMeta[target].mime};charset=utf-8`}
              disabled={!result.valid}
              label="Export"
            />
          </>
        }
      />
    </div>
  );
}
