import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import { CopyButton, DownloadButton, SplitPaneEditor } from '@/components/ui';
import { cn } from '@/lib/cn';

type CodeTarget = 'python' | 'fetch' | 'go' | 'httpie';

interface ParsedCurl {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  basicAuth: string | null;
  insecure: boolean;
}

const SAMPLE_CURL = `curl -X POST "https://api.example.com/v1/deployments?env=staging&dryRun=true" \\
  -H "Authorization: Bearer \${API_TOKEN}" \\
  -H "Content-Type: application/json" \\
  -H "X-Request-Id: req-9421" \\
  -d '{"service":"localforge-worker","version":"1.4.0","replicas":3}'`;

const PRESETS: Array<{ label: string; cmd: string }> = [
  { label: 'POST JSON', cmd: SAMPLE_CURL },
  {
    label: 'GET + Basic Auth',
    cmd: `curl -u "admin:demo-pass" -H "Accept: application/json" "https://api.example.com/v1/metrics?window=1h"`,
  },
  {
    label: 'PATCH + Form Data',
    cmd: `curl -X PATCH https://api.example.com/v1/users/42 \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  --data-urlencode "name=Alice Chen" \\
  --data-urlencode "plan=enterprise"`,
  },
];

function tokenizeShell(input: string): string[] {
  const cleaned = input.replace(/\\\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let curr = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < cleaned.length) {
        curr += cleaned[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        curr += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '\\' && i + 1 < cleaned.length) {
      curr += cleaned[++i];
    } else if (/\s/.test(ch)) {
      if (curr) {
        tokens.push(curr);
        curr = '';
      }
    } else {
      curr += ch;
    }
  }
  if (curr) tokens.push(curr);
  return tokens;
}

function parseCurlCommand(raw: string): ParsedCurl {
  const tokens = tokenizeShell(raw);
  if (tokens.length === 0) throw new Error('Paste a cURL command to convert.');

  let i = tokens[0].toLowerCase() === 'curl' ? 1 : 0;
  let method = '';
  let url = '';
  const headers: Record<string, string> = {};
  const dataParts: string[] = [];
  let basicAuth: string | null = null;
  let insecure = false;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === '-X' || tok === '--request') {
      method = (tokens[++i] || 'GET').toUpperCase();
    } else if (tok === '-H' || tok === '--header') {
      const h = tokens[++i] || '';
      const sep = h.indexOf(':');
      if (sep > 0) {
        headers[h.slice(0, sep).trim()] = h.slice(sep + 1).trim();
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-binary' ||
      tok === '--data-ascii'
    ) {
      dataParts.push(tokens[++i] || '');
    } else if (tok === '--data-urlencode') {
      const part = tokens[++i] || '';
      const eq = part.indexOf('=');
      dataParts.push(
        eq > 0
          ? `${encodeURIComponent(part.slice(0, eq))}=${encodeURIComponent(part.slice(eq + 1))}`
          : encodeURIComponent(part)
      );
    } else if (tok === '--json') {
      headers['Content-Type'] = 'application/json';
      headers['Accept'] = 'application/json';
      dataParts.push(tokens[++i] || '');
    } else if (tok === '-u' || tok === '--user') {
      basicAuth = tokens[++i] || '';
    } else if (tok === '-A' || tok === '--user-agent') {
      headers['User-Agent'] = tokens[++i] || '';
    } else if (tok === '-b' || tok === '--cookie') {
      headers['Cookie'] = tokens[++i] || '';
    } else if (tok === '-k' || tok === '--insecure') {
      insecure = true;
    } else if (tok === '-L' || tok === '--location' || tok === '-s' || tok === '--silent' || tok === '-v' || tok === '-i') {
      // ignore standard transport flags
    } else if (tok === '--url') {
      url = tokens[++i] || '';
    } else if (!tok.startsWith('-') && !url) {
      url = tok;
    }
    i++;
  }

  if (!url) throw new Error('Could not find a target URL in the cURL command.');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;

  const body = dataParts.length > 0 ? dataParts.join('&') : null;
  if (!method) method = body !== null ? 'POST' : 'GET';

  return { method, url, headers, body, basicAuth, insecure };
}

function tryParseJson(str: string | null): unknown | null {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function generatePythonRequests(req: ParsedCurl): string {
  const parsedUrl = new URL(req.url);
  const baseUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
  const queryEntries = Array.from(parsedUrl.searchParams.entries());
  const jsonBody = tryParseJson(req.body);
  const lines: string[] = ['import requests', ''];

  lines.push(`url = ${JSON.stringify(baseUrl)}`);
  if (queryEntries.length > 0) {
    const paramsObj = Object.fromEntries(queryEntries);
    lines.push(`params = ${JSON.stringify(paramsObj, null, 2)}`);
  }
  if (Object.keys(req.headers).length > 0) {
    lines.push(`headers = ${JSON.stringify(req.headers, null, 2)}`);
  }
  if (jsonBody !== null) {
    lines.push(`payload = ${JSON.stringify(jsonBody, null, 2).replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')}`);
  } else if (req.body !== null) {
    lines.push(`data = ${JSON.stringify(req.body)}`);
  }

  lines.push('');
  const args: string[] = [`${JSON.stringify(req.method)}`, 'url'];
  if (queryEntries.length > 0) args.push('params=params');
  if (Object.keys(req.headers).length > 0) args.push('headers=headers');
  if (jsonBody !== null) args.push('json=payload');
  else if (req.body !== null) args.push('data=data');
  if (req.basicAuth) {
    const [u, p = ''] = req.basicAuth.split(':');
    args.push(`auth=(${JSON.stringify(u)}, ${JSON.stringify(p)})`);
  }
  if (req.insecure) args.push('verify=False');
  args.push('timeout=30');

  lines.push(`response = requests.request(\n    ${args.join(',\n    ')}\n)`);
  lines.push('response.raise_for_status()');
  lines.push('print(response.json() if "application/json" in response.headers.get("Content-Type", "") else response.text)');
  return lines.join('\n');
}

function generateJsFetch(req: ParsedCurl): string {
  const headers = { ...req.headers };
  if (req.basicAuth) {
    headers['Authorization'] = `Basic ${btoa(req.basicAuth)}`;
  }
  const jsonBody = tryParseJson(req.body);
  const lines: string[] = [];

  const opts: string[] = [`  method: ${JSON.stringify(req.method)},`];
  if (Object.keys(headers).length > 0) {
    opts.push(
      `  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')},`
    );
  }
  if (jsonBody !== null) {
    opts.push(
      `  body: JSON.stringify(${JSON.stringify(jsonBody, null, 2).replace(/\n/g, '\n  ')}),`
    );
  } else if (req.body !== null) {
    opts.push(`  body: ${JSON.stringify(req.body)},`);
  }

  lines.push(`const response = await fetch(${JSON.stringify(req.url)}, {`);
  lines.push(...opts);
  lines.push('});');
  lines.push('');
  lines.push('if (!response.ok) {');
  lines.push('  throw new Error(`HTTP ${response.status}: ${await response.text()}`);');
  lines.push('}');
  lines.push('const data = await response.json();');
  lines.push('console.log(data);');
  return lines.join('\n');
}

function generateGoNetHttp(req: ParsedCurl): string {
  const hasBody = req.body !== null;
  const lines: string[] = [
    'package main',
    '',
    'import (',
    ...(hasBody ? ['\t"bytes"'] : []),
    '\t"fmt"',
    '\t"io"',
    '\t"net/http"',
    ')',
    '',
    'func main() {',
  ];

  if (hasBody) {
    lines.push(`\tbody := bytes.NewBufferString(${JSON.stringify(req.body)})`);
    lines.push(`\treq, err := http.NewRequest(${JSON.stringify(req.method)}, ${JSON.stringify(req.url)}, body)`);
  } else {
    lines.push(`\treq, err := http.NewRequest(${JSON.stringify(req.method)}, ${JSON.stringify(req.url)}, nil)`);
  }
  lines.push('\tif err != nil {\n\t\tpanic(err)\n\t}');

  for (const [k, v] of Object.entries(req.headers)) {
    lines.push(`\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
  }
  if (req.basicAuth) {
    const [u, p = ''] = req.basicAuth.split(':');
    lines.push(`\treq.SetBasicAuth(${JSON.stringify(u)}, ${JSON.stringify(p)})`);
  }

  lines.push('');
  lines.push('\tresp, err := http.DefaultClient.Do(req)');
  lines.push('\tif err != nil {\n\t\tpanic(err)\n\t}');
  lines.push('\tdefer resp.Body.Close()');
  lines.push('');
  lines.push('\tdata, _ := io.ReadAll(resp.Body)');
  lines.push('\tfmt.Println(resp.Status, string(data))');
  lines.push('}');
  return lines.join('\n');
}

function generateHttpie(req: ParsedCurl): string {
  const parts: string[] = ['http'];
  if (req.basicAuth) parts.push(`-a ${JSON.stringify(req.basicAuth)}`);
  if (req.insecure) parts.push('--verify=no');
  parts.push(req.method, JSON.stringify(req.url));

  for (const [k, v] of Object.entries(req.headers)) {
    parts.push(JSON.stringify(`${k}:${v}`));
  }

  const jsonBody = tryParseJson(req.body);
  if (jsonBody && typeof jsonBody === 'object' && !Array.isArray(jsonBody)) {
    for (const [k, v] of Object.entries(jsonBody as Record<string, unknown>)) {
      if (typeof v === 'string') {
        parts.push(`${k}=${JSON.stringify(v)}`);
      } else {
        parts.push(`${k}:=${JSON.stringify(JSON.stringify(v))}`);
      }
    }
    return parts.join(' \\\n  ');
  }

  if (req.body !== null) {
    return `echo ${JSON.stringify(req.body)} | ${parts.join(' \\\n  ')}`;
  }
  return parts.join(' \\\n  ');
}

const TARGET_META: Record<CodeTarget, { label: string; ext: string; mime: string }> = {
  python: { label: 'Python (requests)', ext: 'request.py', mime: 'text/x-python' },
  fetch: { label: 'JS (fetch)', ext: 'request.js', mime: 'text/javascript' },
  go: { label: 'Go (net/http)', ext: 'main.go', mime: 'text/x-go' },
  httpie: { label: 'HTTPie', ext: 'request.sh', mime: 'text/x-shellscript' },
};

export default function CurlConverter() {
  const [curlInput, setCurlInput] = useState(SAMPLE_CURL);
  const [target, setTarget] = useState<CodeTarget>('python');

  const result = useMemo(() => {
    try {
      const parsed = parseCurlCommand(curlInput);
      const code =
        target === 'python'
          ? generatePythonRequests(parsed)
          : target === 'fetch'
            ? generateJsFetch(parsed)
            : target === 'go'
              ? generateGoNetHttp(parsed)
              : generateHttpie(parsed);
      return { ok: true as const, parsed, code, error: '' };
    } catch (err) {
      return {
        ok: false as const,
        parsed: null,
        code: '',
        error: err instanceof Error ? err.message : 'Failed to parse cURL command.',
      };
    }
  }, [curlInput, target]);

  return (
    <div className="space-y-4">
      {/* Target Language & Presets Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          {(Object.keys(TARGET_META) as CodeTarget[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTarget(k)}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-colors',
                target === k
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              {TARGET_META[k].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 dark:text-zinc-500">Presets:</span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setCurlInput(p.cmd)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600 hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!result.ok && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{result.error}</span>
        </div>
      )}

      <SplitPaneEditor
        minHeightClass="min-h-[460px]"
        leftTitle="Raw cURL Command"
        leftSubtitle={result.ok ? `${result.parsed.method} • ${Object.keys(result.parsed.headers).length} header(s)` : 'syntax error'}
        leftValue={curlInput}
        onLeftChange={setCurlInput}
        leftPlaceholder="Paste a cURL command (copied from Chrome DevTools or API docs)..."
        leftActions={
          <button
            type="button"
            onClick={() => setCurlInput(SAMPLE_CURL)}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Sample</span>
          </button>
        }
        rightTitle={TARGET_META[target].label}
        rightSubtitle={result.ok ? 'ready to run' : 'waiting'}
        rightValue={result.code}
        rightReadOnly
        rightActions={
          <>
            {result.ok && (
              <span className="hidden items-center gap-1 text-[11px] text-emerald-600 sm:inline-flex dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Converted
              </span>
            )}
            <CopyButton
              value={result.code}
              disabled={!result.ok}
              toastMessage={`Copied ${TARGET_META[target].label} snippet`}
            />
            <DownloadButton
              content={result.code}
              filename={TARGET_META[target].ext}
              mimeType={`${TARGET_META[target].mime};charset=utf-8`}
              disabled={!result.ok}
              label="Export"
            />
          </>
        }
      />
    </div>
  );
}
