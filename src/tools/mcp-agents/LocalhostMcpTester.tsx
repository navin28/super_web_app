import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Info,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { CopyButton, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';

interface DiscoveredTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface WireLogEntry {
  id: string;
  time: string;
  method: string;
  status: 'ok' | 'error';
  latencyMs: number;
  request: unknown;
  response: unknown;
}

const PROXY_STDIO_SNIPPET = `npx -y supergateway --stdio "npx -y @modelcontextprotocol/server-filesystem ." --port 8000 --cors`;
const PROXY_CORS_SNIPPET = `npx -y mcp-cors-proxy --target http://localhost:3001/mcp --port 8080`;

function buildSampleArgs(schema?: Record<string, unknown>): string {
  if (!schema || typeof schema !== 'object') return '{}';
  const props = schema.properties;
  if (!props || typeof props !== 'object') return '{}';

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(props as Record<string, Record<string, unknown>>)) {
    const t = val?.type;
    if (val?.default !== undefined) out[key] = val.default;
    else if (Array.isArray(val?.enum) && val.enum.length > 0) out[key] = val.enum[0];
    else if (t === 'string') out[key] = '';
    else if (t === 'number' || t === 'integer') out[key] = 0;
    else if (t === 'boolean') out[key] = false;
    else if (t === 'array') out[key] = [];
    else if (t === 'object') out[key] = {};
  }
  return JSON.stringify(out, null, 2);
}

async function parseMcpHttpResponse(res: Response): Promise<unknown> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!text.trim()) return { status: res.status, empty: true };

  if (contentType.includes('text/event-stream')) {
    const dataLines = text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);

    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(dataLines[i]);
      } catch {
        // continue
      }
    }
    return { rawSse: text };
  }

  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
}

export default function LocalhostMcpTester() {
  const { success, error, info } = useToast();
  const [endpointUrl, setEndpointUrl] = useState('http://localhost:8000/mcp');
  const [headers, setHeaders] = useState<Array<{ key: string; value: string }>>([]);
  const [sessionId, setSessionId] = useState<string>('');
  const [serverInfo, setServerInfo] = useState<string>('');
  const [tools, setTools] = useState<DiscoveredTool[]>([]);
  const [selectedTool, setSelectedTool] = useState<DiscoveredTool | null>(null);
  const [argsJson, setArgsJson] = useState('{}');
  const [callResult, setCallResult] = useState<string>('');
  const [wireLogs, setWireLogs] = useState<WireLogEntry[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [lastError, setLastError] = useState<string>('');
  const [showProxyHelp, setShowProxyHelp] = useState(true);

  const rpcCounter = useRef(1);

  const sendJsonRpc = async (
    method: string,
    params?: Record<string, unknown>,
    isNotification = false
  ): Promise<{ ok: boolean; data: unknown; latencyMs: number }> => {
    const rpcId = isNotification ? undefined : rpcCounter.current++;
    const payload = isNotification
      ? { jsonrpc: '2.0', method, ...(params ? { params } : {}) }
      : { jsonrpc: '2.0', id: rpcId, method, ...(params ? { params } : {}) };

    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (sessionId) {
      reqHeaders['Mcp-Session-Id'] = sessionId;
    }
    for (const h of headers) {
      if (h.key.trim()) reqHeaders[h.key.trim()] = h.value;
    }

    const start = performance.now();
    try {
      const res = await fetch(endpointUrl.trim(), {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(payload),
      });

      const returnedSession = res.headers.get('mcp-session-id');
      if (returnedSession) setSessionId(returnedSession);

      const data = await parseMcpHttpResponse(res);
      const latencyMs = Math.round(performance.now() - start);
      const hasRpcError =
        Boolean(data && typeof data === 'object' && 'error' in (data as Record<string, unknown>)) ||
        !res.ok;

      setWireLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          time: new Date().toLocaleTimeString(),
          method,
          status: hasRpcError ? 'error' : 'ok',
          latencyMs,
          request: payload,
          response: data,
        },
        ...prev.slice(0, 29),
      ]);

      return { ok: !hasRpcError, data, latencyMs };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - start);
      const message =
        err instanceof Error
          ? err.message
          : 'Network/CORS error connecting to endpoint.';

      setWireLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          time: new Date().toLocaleTimeString(),
          method,
          status: 'error',
          latencyMs,
          request: payload,
          response: { networkError: message },
        },
        ...prev.slice(0, 29),
      ]);

      throw new Error(
        `${message} — Verify the server is running on ${endpointUrl} and sends Access-Control-Allow-Origin headers (see proxy snippet below).`
      );
    }
  };

  const handleConnectAndList = async () => {
    if (!endpointUrl.trim()) return;
    setIsBusy(true);
    setLastError('');
    try {
      const initRes = await sendJsonRpc('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'localforge-mcp-tester', version: '0.1.0' },
      });

      const initObj = initRes.data as {
        result?: { serverInfo?: { name?: string; version?: string } };
      };
      if (initObj?.result?.serverInfo?.name) {
        setServerInfo(
          `${initObj.result.serverInfo.name}${initObj.result.serverInfo.version ? ` v${initObj.result.serverInfo.version}` : ''}`
        );
      }

      // Send initialized notification (best-effort)
      try {
        await sendJsonRpc('notifications/initialized', undefined, true);
      } catch {
        // Some lightweight gateways ignore notifications
      }

      const listRes = await sendJsonRpc('tools/list', {});
      const listObj = listRes.data as { result?: { tools?: DiscoveredTool[] } };
      const discovered = Array.isArray(listObj?.result?.tools) ? listObj.result.tools : [];
      setTools(discovered);
      if (discovered.length > 0) {
        setSelectedTool(discovered[0]);
        setArgsJson(buildSampleArgs(discovered[0].inputSchema));
      }
      success(`Connected — discovered ${discovered.length} tool(s)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect.';
      setLastError(msg);
      error('Connection failed', 'Check server status and CORS headers.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCallTool = async () => {
    if (!selectedTool) return;
    let parsedArgs: Record<string, unknown>;
    try {
      parsedArgs = JSON.parse(argsJson || '{}') as Record<string, unknown>;
    } catch (err) {
      error('Invalid arguments JSON', err instanceof Error ? err.message : 'Fix JSON syntax.');
      return;
    }

    setIsBusy(true);
    setLastError('');
    try {
      const res = await sendJsonRpc('tools/call', {
        name: selectedTool.name,
        arguments: parsedArgs,
      });
      setCallResult(JSON.stringify(res.data, null, 2));
      info(`Executed ${selectedTool.name}`, `Completed in ${res.latencyMs}ms`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tool call failed.';
      setLastError(msg);
      error('Tool call failed');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Browser Constraint & Local Proxy Helper */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-500/8 p-3.5 text-xs dark:bg-sky-500/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sky-800 dark:text-sky-300">
            <Info className="h-4 w-4 shrink-0" />
            <span>Browser Constraint: Testing Local stdio &amp; CORS MCP Servers</span>
          </div>
          <button
            type="button"
            onClick={() => setShowProxyHelp((v) => !v)}
            className="text-[11px] font-medium text-sky-700 underline dark:text-sky-400"
          >
            {showProxyHelp ? 'Hide proxy snippets' : 'Show proxy snippets'}
          </button>
        </div>

        {showProxyHelp && (
          <div className="mt-2.5 space-y-2 text-slate-600 dark:text-zinc-300">
            <p>
              Browsers connect directly via <code className="font-mono">fetch</code> to{' '}
              <code className="font-mono">http://localhost:...</code> or CORS-enabled HTTP MCP
              endpoints, but cannot spawn local <code className="font-mono">stdio</code> processes
              directly. Bridge any local <code className="font-mono">stdio</code> server or add CORS
              headers in one command:
            </p>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
                <code className="truncate font-mono text-[11px] text-slate-800 dark:text-zinc-200">
                  {PROXY_STDIO_SNIPPET}
                </code>
                <CopyButton value={PROXY_STDIO_SNIPPET} label="Copy" toastMessage="Copied stdio bridge command" />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
                <code className="truncate font-mono text-[11px] text-slate-800 dark:text-zinc-200">
                  {PROXY_CORS_SNIPPET}
                </code>
                <CopyButton value={PROXY_CORS_SNIPPET} label="Copy" toastMessage="Copied CORS proxy snippet" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Endpoint Connection Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950">
            <Plug className="h-4 w-4 shrink-0 text-emerald-500" />
            <input
              type="url"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder="http://localhost:8000/mcp"
              className="w-full bg-transparent font-mono text-xs text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleConnectAndList}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isBusy && 'animate-spin')} />
            <span>Initialize &amp; List Tools</span>
          </button>

          <button
            type="button"
            onClick={() => setHeaders((prev) => [...prev, { key: 'Authorization', value: 'Bearer ' }])}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Header</span>
          </button>
        </div>

        {/* Custom Headers (RAM only) */}
        {headers.length > 0 && (
          <div className="space-y-1.5">
            {headers.map((h, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={h.key}
                  placeholder="Header name"
                  onChange={(e) => {
                    const next = [...headers];
                    next[idx] = { ...h, key: e.target.value };
                    setHeaders(next);
                  }}
                  className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                />
                <input
                  type="text"
                  value={h.value}
                  placeholder="Header value (RAM only)"
                  onChange={(e) => {
                    const next = [...headers];
                    next[idx] = { ...h, value: e.target.value };
                    setHeaders(next);
                  }}
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                />
                <button
                  type="button"
                  onClick={() => setHeaders((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {(serverInfo || sessionId) && (
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
            {serverInfo && <span>Server: {serverInfo}</span>}
            {sessionId && <span>Mcp-Session-Id: {sessionId}</span>}
          </div>
        )}

        {lastError && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{lastError}</span>
          </div>
        )}
      </div>

      {/* Main Testing Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Discovered Tools */}
        <div className="lg:col-span-4">
          <PaneCard
            title="Discovered Tools"
            subtitle={`${tools.length}`}
            className="h-full min-h-[420px]"
          >
            {tools.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-slate-400 dark:text-zinc-500">
                <Wrench className="mb-2 h-6 w-6 opacity-40" />
                <p>Click &ldquo;Initialize &amp; List Tools&rdquo; to query your local MCP server.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {tools.map((tool) => {
                  const active = selectedTool?.name === tool.name;
                  return (
                    <button
                      key={tool.name}
                      type="button"
                      onClick={() => {
                        setSelectedTool(tool);
                        setArgsJson(buildSampleArgs(tool.inputSchema));
                        setCallResult('');
                      }}
                      className={cn(
                        'block w-full px-3.5 py-2.5 text-left transition-colors',
                        active
                          ? 'bg-emerald-500/12 dark:bg-emerald-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                      )}
                    >
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        {tool.name}
                      </p>
                      {tool.description && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-zinc-400">
                          {tool.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </PaneCard>
        </div>

        {/* Tool Invocation + Result */}
        <div className="space-y-4 lg:col-span-8">
          <PaneCard
            title={selectedTool ? `Invoke: ${selectedTool.name}` : 'Tool Call Runner'}
            className="min-h-[240px]"
            actions={
              <button
                type="button"
                disabled={!selectedTool || isBusy}
                onClick={handleCallTool}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Play className="h-3 w-3" />
                <span>Execute tools/call</span>
              </button>
            }
          >
            <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-zinc-800">
              <div className="flex flex-col">
                <div className="border-b border-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:border-zinc-800/80 dark:text-zinc-400">
                  Arguments JSON
                </div>
                <textarea
                  value={argsJson}
                  onChange={(e) => setArgsJson(e.target.value)}
                  rows={8}
                  spellCheck={false}
                  className="w-full flex-1 resize-none bg-transparent p-3 font-mono text-xs text-slate-800 focus:outline-none dark:text-zinc-200"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:border-zinc-800/80 dark:text-zinc-400">
                  <span>Response Payload</span>
                  {callResult && <CopyButton value={callResult} size="sm" variant="ghost" />}
                </div>
                <pre className="max-h-56 flex-1 overflow-auto p-3 font-mono text-xs text-slate-800 dark:text-zinc-200">
                  {callResult || '// Tool response will appear here after execution'}
                </pre>
              </div>
            </div>
          </PaneCard>

          {/* Wire-Level Traffic Log */}
          <PaneCard
            title="Live JSON-RPC Traffic Log"
            subtitle={`${wireLogs.length} calls`}
            className="min-h-[170px]"
            actions={
              wireLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setWireLogs([])}
                  className="text-xs text-slate-500 hover:text-rose-500 dark:text-zinc-400"
                >
                  Clear log
                </button>
              )
            }
          >
            {wireLogs.length === 0 ? (
              <div className="flex items-center gap-2 p-4 text-xs text-slate-400 dark:text-zinc-500">
                <Terminal className="h-4 w-4" />
                <span>No JSON-RPC requests sent yet. Requests go directly from your browser.</span>
              </div>
            ) : (
              <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto font-mono text-xs dark:divide-zinc-800/80">
                {wireLogs.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          entry.status === 'ok' ? 'bg-emerald-500' : 'bg-rose-500'
                        )}
                      />
                      <span className="font-semibold text-slate-800 dark:text-zinc-200">
                        {entry.method}
                      </span>
                      <span className="text-[11px] text-slate-400">{entry.time}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {entry.latencyMs}ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
