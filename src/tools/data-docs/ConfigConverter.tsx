import { useMemo, useState } from 'react';
import { dump as dumpYaml, load as loadYaml } from 'js-yaml';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Filter,
  RotateCcw,
} from 'lucide-react';
import { CopyButton, DownloadButton, SplitPaneEditor } from '@/components/ui';
import { cn } from '@/lib/cn';

type ConfigFormat = 'json' | 'yaml' | 'toml' | 'xml' | 'env';

const FORMAT_META: Record<ConfigFormat, { label: string; ext: string; mime: string }> = {
  json: { label: 'JSON', ext: 'config.json', mime: 'application/json' },
  yaml: { label: 'YAML', ext: 'config.yaml', mime: 'text/yaml' },
  toml: { label: 'TOML', ext: 'config.toml', mime: 'application/toml' },
  xml: { label: 'XML', ext: 'config.xml', mime: 'application/xml' },
  env: { label: '.env', ext: '.env', mime: 'text/plain' },
};

const SAMPLE_YAML = `app:
  name: localforge-gateway
  version: 2.1.0
  debug: false
server:
  host: 127.0.0.1
  port: 8080
  cors: true
workers:
  - name: tokenizer
    concurrency: 2
    enabled: true
  - name: duckdb
    concurrency: 1
    enabled: true
  - name: pdf-ocr
    concurrency: 1
    enabled: false`;

// --- XML Parser & Serializer (zero external deps, browser DOMParser) ---
function coercePrimitive(text: string): unknown {
  const t = text.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(t) && t.length < 16) return Number(t);
  return text;
}

function xmlElementToValue(el: Element): unknown {
  const children = Array.from(el.children);
  const attrs = Array.from(el.attributes);

  if (children.length === 0 && attrs.length === 0) {
    return coercePrimitive(el.textContent ?? '');
  }

  const obj: Record<string, unknown> = {};
  for (const attr of attrs) {
    obj[`@${attr.name}`] = coercePrimitive(attr.value);
  }

  for (const child of children) {
    const val = xmlElementToValue(child);
    if (child.tagName in obj) {
      const existing = obj[child.tagName];
      obj[child.tagName] = Array.isArray(existing) ? [...existing, val] : [existing, val];
    } else {
      obj[child.tagName] = val;
    }
  }

  if (children.length === 0 && el.textContent?.trim()) {
    obj['#text'] = coercePrimitive(el.textContent.trim());
  }

  return obj;
}

function parseXml(raw: string): unknown {
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, 'application/xml');
  const errNode = doc.querySelector('parsererror');
  if (errNode) {
    throw new Error(errNode.textContent?.split('\n')[0] || 'Invalid XML syntax');
  }
  const root = doc.documentElement;
  return { [root.tagName]: xmlElementToValue(root) };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toXmlNode(tag: string, value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  const safeTag = tag.replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/^[^a-zA-Z_]/, '_$&') || 'item';

  if (value === null || value === undefined) {
    return `${pad}<${safeTag} />`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toXmlNode(safeTag, item, indent)).join('\n');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    const attrs: string[] = [];
    const childLines: string[] = [];
    let textContent = '';

    for (const [k, v] of entries) {
      if (k.startsWith('@')) {
        attrs.push(`${k.slice(1)}="${escapeXml(String(v ?? ''))}"`);
      } else if (k === '#text') {
        textContent = escapeXml(String(v ?? ''));
      } else {
        childLines.push(toXmlNode(k, v, indent + 1));
      }
    }

    const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
    if (childLines.length === 0) {
      return textContent
        ? `${pad}<${safeTag}${attrStr}>${textContent}</${safeTag}>`
        : `${pad}<${safeTag}${attrStr} />`;
    }
    return `${pad}<${safeTag}${attrStr}>\n${childLines.join('\n')}\n${pad}</${safeTag}>`;
  }
  return `${pad}<${safeTag}>${escapeXml(String(value))}</${safeTag}>`;
}

function serializeXml(data: unknown): string {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const keys = Object.keys(data as Record<string, unknown>);
    if (keys.length === 1) {
      const k = keys[0];
      return `<?xml version="1.0" encoding="UTF-8"?>\n${toXmlNode(k, (data as Record<string, unknown>)[k], 0)}`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${toXmlNode('config', data, 0)}`;
}

// --- .env Parser & Serializer ---
function parseEnv(raw: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 1) continue;
    const key = trimmed.slice(0, eqIdx).replace(/^export\s+/, '').trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = coercePrimitive(val);
  }
  return out;
}

function flattenForEnv(obj: unknown, prefix = '', acc: Array<[string, string]> = []): Array<[string, string]> {
  if (obj === null || obj === undefined) {
    if (prefix) acc.push([prefix, '']);
    return acc;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      const key = prefix ? `${prefix}_${idx}` : `ITEM_${idx}`;
      flattenForEnv(item, key, acc);
    });
    return acc;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const cleanKey = k.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
      const nextPrefix = prefix ? `${prefix}_${cleanKey}` : cleanKey;
      flattenForEnv(v, nextPrefix, acc);
    }
    return acc;
  }
  const str = String(obj);
  const formatted = /[\s#"']/.test(str) ? JSON.stringify(str) : str;
  acc.push([prefix || 'VALUE', formatted]);
  return acc;
}

function serializeEnv(data: unknown): string {
  return flattenForEnv(data)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

// --- Parse & Serialize Dispatch ---
function parseConfig(raw: string, format: ConfigFormat): unknown {
  if (!raw.trim()) return {};
  switch (format) {
    case 'json':
      return JSON.parse(raw);
    case 'yaml':
      return loadYaml(raw);
    case 'toml':
      return parseToml(raw);
    case 'xml':
      return parseXml(raw);
    case 'env':
      return parseEnv(raw);
  }
}

function serializeConfig(data: unknown, format: ConfigFormat): string {
  switch (format) {
    case 'json':
      return JSON.stringify(data, null, 2);
    case 'yaml':
      return dumpYaml(data, { indent: 2, lineWidth: 100 });
    case 'toml': {
      const tomlRoot =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : { value: data };
      return stringifyToml(tomlRoot as Parameters<typeof stringifyToml>[0]);
    }
    case 'xml':
      return serializeXml(data);
    case 'env':
      return serializeEnv(data);
  }
}

// --- Lightweight JSONPath / JQ-style Query Evaluator ---
function evaluateQuery(data: unknown, query: string): unknown {
  const q = query.trim();
  if (!q || q === '$' || q === '.') return data;

  // Handle recursive descent like `..port` or `$..name`
  if (q.startsWith('..') || q.startsWith('$..')) {
    const key = q.replace(/^\$?\.\./, '').trim();
    const matches: unknown[] = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
      } else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (k === key) matches.push(v);
          walk(v);
        }
      }
    };
    walk(data);
    return matches;
  }

  // Normalize JQ `.workers[].name` or JSONPath `$.workers[*].name` into path tokens
  const normalized = q.replace(/^\$\.?/, '').replace(/^\./, '');
  const tokens: Array<{ type: 'key'; key: string } | { type: 'index'; idx: number } | { type: 'wildcard' }> = [];

  const tokenRegex = /([^.[\]]+)|\[(\*|\d+|"[^"]+"|'[^']+'|)\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match[1] !== undefined) {
      tokens.push({ type: 'key', key: match[1] });
    } else if (match[2] !== undefined) {
      const inner = match[2];
      if (inner === '' || inner === '*') {
        tokens.push({ type: 'wildcard' });
      } else if (/^\d+$/.test(inner)) {
        tokens.push({ type: 'index', idx: Number(inner) });
      } else {
        tokens.push({ type: 'key', key: inner.slice(1, -1) });
      }
    }
  }

  const applyTokens = (current: unknown, idx: number): unknown => {
    if (idx >= tokens.length) return current;
    const tok = tokens[idx];
    if (current === null || current === undefined) return undefined;

    if (tok.type === 'wildcard') {
      if (Array.isArray(current)) {
        return current.map((item) => applyTokens(item, idx + 1)).filter((v) => v !== undefined);
      }
      if (typeof current === 'object') {
        return Object.values(current as Record<string, unknown>)
          .map((v) => applyTokens(v, idx + 1))
          .filter((v) => v !== undefined);
      }
      return undefined;
    }

    if (tok.type === 'index') {
      if (Array.isArray(current)) {
        return applyTokens(current[tok.idx], idx + 1);
      }
      return undefined;
    }

    if (typeof current === 'object' && !Array.isArray(current)) {
      return applyTokens((current as Record<string, unknown>)[tok.key], idx + 1);
    }
    return undefined;
  };

  return applyTokens(data, 0);
}

export default function ConfigConverter() {
  const [sourceFormat, setSourceFormat] = useState<ConfigFormat>('yaml');
  const [targetFormat, setTargetFormat] = useState<ConfigFormat>('toml');
  const [input, setInput] = useState(SAMPLE_YAML);
  const [queryExpr, setQueryExpr] = useState('');

  const result = useMemo(() => {
    try {
      const parsed = parseConfig(input, sourceFormat);
      const queried = queryExpr.trim() ? evaluateQuery(parsed, queryExpr) : parsed;
      const output = serializeConfig(queried, targetFormat);
      return { ok: true as const, output, error: '' };
    } catch (err) {
      return {
        ok: false as const,
        output: '',
        error: err instanceof Error ? err.message : 'Conversion failed.',
      };
    }
  }, [input, sourceFormat, targetFormat, queryExpr]);

  const handleSwap = () => {
    if (result.ok && result.output) {
      setInput(result.output);
    }
    setSourceFormat(targetFormat);
    setTargetFormat(sourceFormat);
    setQueryExpr('');
  };

  return (
    <div className="space-y-4">
      {/* Format & Query Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            {(Object.keys(FORMAT_META) as ConfigFormat[]).map((fmt) => (
              <button
                key={`src-${fmt}`}
                type="button"
                onClick={() => setSourceFormat(fmt)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-mono font-medium transition-colors',
                  sourceFormat === fmt
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                )}
              >
                {FORMAT_META[fmt].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSwap}
            title="Swap source and target formats"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Swap</span>
          </button>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            {(Object.keys(FORMAT_META) as ConfigFormat[]).map((fmt) => (
              <button
                key={`tgt-${fmt}`}
                type="button"
                onClick={() => setTargetFormat(fmt)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-mono font-medium transition-colors',
                  targetFormat === fmt
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                )}
              >
                {FORMAT_META[fmt].label}
              </button>
            ))}
          </div>
        </div>

        {/* JSONPath / JQ Filter */}
        <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 sm:max-w-sm dark:border-zinc-700 dark:bg-zinc-950">
          <Filter className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
          <input
            type="text"
            value={queryExpr}
            onChange={(e) => setQueryExpr(e.target.value)}
            placeholder="Query: $.workers[*].name or .server.port or ..enabled"
            className="w-full bg-transparent font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-500"
          />
          {queryExpr && (
            <button
              type="button"
              onClick={() => setQueryExpr('')}
              className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Validation Banner */}
      {!result.ok && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{result.error}</span>
        </div>
      )}

      {/* Dual Pane */}
      <SplitPaneEditor
        minHeightClass="min-h-[480px]"
        leftTitle={`Source (${FORMAT_META[sourceFormat].label})`}
        leftSubtitle={result.ok ? 'valid' : 'parse error'}
        leftValue={input}
        onLeftChange={setInput}
        leftPlaceholder={`Paste ${FORMAT_META[sourceFormat].label} here...`}
        leftActions={
          <button
            type="button"
            onClick={() => {
              setSourceFormat('yaml');
              setInput(SAMPLE_YAML);
              setQueryExpr('');
            }}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Sample</span>
          </button>
        }
        rightTitle={`Output (${FORMAT_META[targetFormat].label})`}
        rightSubtitle={queryExpr.trim() ? `filtered by ${queryExpr}` : 'converted'}
        rightValue={result.output}
        rightReadOnly
        rightActions={
          <>
            {result.ok && (
              <span className="hidden items-center gap-1 text-[11px] text-emerald-600 sm:inline-flex dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Valid
              </span>
            )}
            <CopyButton
              value={result.output}
              disabled={!result.ok}
              toastMessage={`Copied ${FORMAT_META[targetFormat].label}`}
            />
            <DownloadButton
              content={result.output}
              filename={FORMAT_META[targetFormat].ext}
              mimeType={`${FORMAT_META[targetFormat].mime};charset=utf-8`}
              disabled={!result.ok}
              label="Export"
            />
          </>
        }
      />
    </div>
  );
}
