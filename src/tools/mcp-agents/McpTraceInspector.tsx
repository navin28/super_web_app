import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/download';

const SAMPLE_MCP_TRACE = `2026-12-08T10:12:00.010Z [CLIENT->SERVER] {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{"roots":{"listChanged":true}},"clientInfo":{"name":"localforge-cli","version":"1.2.0"}}}
2026-12-08T10:12:00.052Z [SERVER->CLIENT] {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26","capabilities":{"tools":{"listChanged":true}},"serverInfo":{"name":"github-mcp","version":"0.9.4"}}}
2026-12-08T10:12:00.058Z [CLIENT->SERVER] {"jsonrpc":"2.0","method":"notifications/initialized"}
2026-12-08T10:12:00.070Z [CLIENT->SERVER] {"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}
2026-12-08T10:12:00.135Z [SERVER->CLIENT] {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"search_issues","description":"Search repo issues"},{"name":"get_file_contents","description":"Read file from repo"},{"name":"create_pull_request","description":"Open a PR"}]}}
2026-12-08T10:12:00.410Z [CLIENT->SERVER] {"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_issues","arguments":{"repo":"navin28/super_web_app","query":"is:open label:bug"}}}
event: message
data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progressToken":"tok-3","progress":50,"total":100}}
2026-12-08T10:12:00.892Z [SERVER->CLIENT] {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"Found 2 open bugs: #14 (Worker race), #19 (Dark scrollbar)"}]}}
2026-12-08T10:12:01.020Z [CLIENT->SERVER] {"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_file_contents","arguments":{"path":"src/missing.ts"}}}
2026-12-08T10:12:01.184Z [SERVER->CLIENT] {"jsonrpc":"2.0","id":4,"error":{"code":-32602,"message":"File not found: src/missing.ts","data":{"path":"src/missing.ts"}}}`;

interface RawRpcFrame {
  index: number;
  timestampMs: number | null;
  timestampLabel: string;
  directionHint?: 'client' | 'server';
  rawBytes: number;
  payload: Record<string, unknown>;
}

interface TraceStep {
  key: string;
  id: string | number | null;
  kind: 'rpc' | 'notification' | 'orphan-response';
  method: string;
  toolName?: string;
  status: 'ok' | 'error' | 'pending' | 'notification';
  errorCode?: number;
  errorMessage?: string;
  latencyMs: number | null;
  requestBytes: number;
  responseBytes: number;
  timestampLabel: string;
  requestPayload?: Record<string, unknown>;
  responsePayload?: Record<string, unknown>;
}

function extractTimestamp(prefix: string): { ms: number | null; label: string } {
  const isoMatch = prefix.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/);
  if (isoMatch) {
    const parsed = Date.parse(isoMatch[0]);
    if (!Number.isNaN(parsed)) {
      const timeOnly = isoMatch[0].split(/[T ]/)[1]?.replace(/Z$/, '') ?? isoMatch[0];
      return { ms: parsed, label: timeOnly };
    }
  }
  const timeMatch = prefix.match(/(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/);
  if (timeMatch) {
    const [, h, m, s, frac = '0'] = timeMatch;
    const ms =
      (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000 +
      Number(frac.padEnd(3, '0'));
    return { ms, label: timeMatch[0] };
  }
  return { ms: null, label: '' };
}

function parseTraceLogs(raw: string): { steps: TraceStep[]; parseSkipped: number } {
  const lines = raw.split('\n');
  const frames: RawRpcFrame[] = [];
  let parseSkipped = 0;
  let lastTimestamp: { ms: number | null; label: string } = { ms: null, label: '' };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('event:') || line.startsWith(':')) continue;

    let candidate = line;
    let prefix = '';

    if (candidate.startsWith('data:')) {
      candidate = candidate.slice(5).trim();
    } else {
      const jsonStart = candidate.indexOf('{');
      if (jsonStart < 0) continue;
      prefix = candidate.slice(0, jsonStart);
      candidate = candidate.slice(jsonStart);
    }

    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        parseSkipped++;
        continue;
      }
      const obj = parsed as Record<string, unknown>;
      if (obj.jsonrpc !== '2.0' && !('method' in obj) && !('result' in obj) && !('error' in obj)) {
        parseSkipped++;
        continue;
      }

      const ts = prefix ? extractTimestamp(prefix) : lastTimestamp;
      if (ts.ms !== null) lastTimestamp = ts;

      const directionHint = /SERVER\s*->\s*CLIENT|<<<|RECV/i.test(prefix)
        ? 'server'
        : /CLIENT\s*->\s*SERVER|>>>|SEND/i.test(prefix)
          ? 'client'
          : undefined;

      frames.push({
        index: frames.length,
        timestampMs: ts.ms,
        timestampLabel: ts.label || `#${frames.length + 1}`,
        directionHint,
        rawBytes: new TextEncoder().encode(candidate).length,
        payload: obj,
      });
    } catch {
      parseSkipped++;
    }
  }

  const steps: TraceStep[] = [];
  const pendingById = new Map<string, TraceStep>();

  for (const frame of frames) {
    const { payload } = frame;
    const hasId = payload.id !== undefined && payload.id !== null;
    const hasMethod = typeof payload.method === 'string';
    const hasResultOrError = 'result' in payload || 'error' in payload;

    if (hasMethod && hasId) {
      const idKey = String(payload.id);
      const method = String(payload.method);
      const params =
        payload.params && typeof payload.params === 'object'
          ? (payload.params as Record<string, unknown>)
          : undefined;
      const toolName =
        method === 'tools/call' && typeof params?.name === 'string' ? params.name : undefined;

      const step: TraceStep = {
        key: `rpc-${frame.index}-${idKey}`,
        id: payload.id as string | number,
        kind: 'rpc',
        method,
        toolName,
        status: 'pending',
        latencyMs: null,
        requestBytes: frame.rawBytes,
        responseBytes: 0,
        timestampLabel: frame.timestampLabel,
        requestPayload: payload,
      };
      (step as TraceStep & { _reqTs?: number | null })._reqTs = frame.timestampMs;
      steps.push(step);
      pendingById.set(idKey, step);
    } else if (hasMethod && !hasId) {
      steps.push({
        key: `notif-${frame.index}`,
        id: null,
        kind: 'notification',
        method: String(payload.method),
        status: 'notification',
        latencyMs: null,
        requestBytes: frame.rawBytes,
        responseBytes: 0,
        timestampLabel: frame.timestampLabel,
        requestPayload: payload,
      });
    } else if (hasResultOrError && hasId) {
      const idKey = String(payload.id);
      const reqStep = pendingById.get(idKey) as (TraceStep & { _reqTs?: number | null }) | undefined;
      const errObj =
        payload.error && typeof payload.error === 'object'
          ? (payload.error as Record<string, unknown>)
          : undefined;
      const isToolError =
        payload.result &&
        typeof payload.result === 'object' &&
        (payload.result as Record<string, unknown>).isError === true;

      if (reqStep) {
        reqStep.responsePayload = payload;
        reqStep.responseBytes = frame.rawBytes;
        if (errObj) {
          reqStep.status = 'error';
          reqStep.errorCode = typeof errObj.code === 'number' ? errObj.code : undefined;
          reqStep.errorMessage = typeof errObj.message === 'string' ? errObj.message : 'RPC Error';
        } else if (isToolError) {
          reqStep.status = 'error';
          reqStep.errorMessage = 'Tool returned isError: true';
        } else {
          reqStep.status = 'ok';
        }
        if (reqStep._reqTs !== null && reqStep._reqTs !== undefined && frame.timestampMs !== null) {
          reqStep.latencyMs = Math.max(0, Math.round(frame.timestampMs - reqStep._reqTs));
        }
        pendingById.delete(idKey);
      } else {
        steps.push({
          key: `orphan-${frame.index}-${idKey}`,
          id: payload.id as string | number,
          kind: 'orphan-response',
          method: `response #${idKey}`,
          status: errObj ? 'error' : 'ok',
          errorCode: typeof errObj?.code === 'number' ? errObj.code : undefined,
          errorMessage: typeof errObj?.message === 'string' ? errObj.message : undefined,
          latencyMs: null,
          requestBytes: 0,
          responseBytes: frame.rawBytes,
          timestampLabel: frame.timestampLabel,
          responsePayload: payload,
        });
      }
    }
  }

  return { steps, parseSkipped };
}

export default function McpTraceInspector() {
  const [rawLog, setRawLog] = useState(SAMPLE_MCP_TRACE);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'errors' | 'tools'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const { steps, parseSkipped } = useMemo(() => parseTraceLogs(rawLog), [rawLog]);

  const filteredSteps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return steps.filter((s) => {
      if (filterStatus === 'errors' && s.status !== 'error') return false;
      if (filterStatus === 'tools' && !s.method.startsWith('tools/')) return false;
      if (q) {
        const hay = `${s.method} ${s.toolName ?? ''} ${s.errorMessage ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [steps, filterStatus, searchQuery]);

  const activeStep = useMemo(() => {
    if (selectedKey) {
      const found = filteredSteps.find((s) => s.key === selectedKey);
      if (found) return found;
    }
    return filteredSteps[0] ?? null;
  }, [filteredSteps, selectedKey]);

  const stats = useMemo(() => {
    const errors = steps.filter((s) => s.status === 'error').length;
    const totalBytes = steps.reduce((sum, s) => sum + s.requestBytes + s.responseBytes, 0);
    const latencies = steps
      .map((s) => s.latencyMs)
      .filter((v): v is number => v !== null);
    const maxLatency = latencies.length ? Math.max(...latencies) : 1;
    const avgLatency = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;
    return { errors, totalBytes, maxLatency, avgLatency };
  }, [steps]);

  const exportTimelineJson = useMemo(
    () =>
      JSON.stringify(
        steps.map((s) => ({
          id: s.id,
          method: s.method,
          toolName: s.toolName,
          status: s.status,
          latencyMs: s.latencyMs,
          requestBytes: s.requestBytes,
          responseBytes: s.responseBytes,
          errorCode: s.errorCode,
          errorMessage: s.errorMessage,
        })),
        null,
        2
      ),
    [steps]
  );

  return (
    <div className="space-y-4">
      {/* KPI Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Trace Steps</p>
          <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-zinc-100">
            {steps.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">RPC Errors</p>
          <p
            className={cn(
              'mt-1 font-mono text-lg font-bold',
              stats.errors > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
            )}
          >
            {stats.errors}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Avg Latency</p>
          <p className="mt-1 font-mono text-lg font-bold text-sky-600 dark:text-sky-400">
            {stats.avgLatency !== null ? `${stats.avgLatency} ms` : 'n/a'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Wire Payload</p>
          <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-zinc-100">
            {formatBytes(stats.totalBytes)}
          </p>
        </div>
      </div>

      {/* Raw Log Input */}
      <PaneCard
        title="Raw stdio / SSE JSON-RPC 2.0 Log Input"
        subtitle={parseSkipped > 0 ? `${parseSkipped} non-JSON lines ignored` : 'NDJSON & SSE'}
        className="min-h-[180px]"
        actions={
          <>
            <button
              type="button"
              onClick={() => setRawLog(SAMPLE_MCP_TRACE)}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sample Trace</span>
            </button>
            <DownloadButton
              content={exportTimelineJson}
              filename="mcp-trace-summary.json"
              mimeType="application/json;charset=utf-8"
              label="Export Timeline"
            />
          </>
        }
      >
        <textarea
          value={rawLog}
          onChange={(e) => setRawLog(e.target.value)}
          rows={6}
          spellCheck={false}
          placeholder='Paste raw MCP stdio JSON lines or SSE "data: {...}" frames...'
          className="w-full resize-y bg-transparent p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
        />
      </PaneCard>

      {/* Timeline + Step Payload Inspector */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Timeline List */}
        <div className="lg:col-span-6">
          <PaneCard
            title="MCP Call Timeline"
            subtitle={`${filteredSteps.length} shown`}
            className="min-h-[440px]"
            actions={
              <div className="flex items-center gap-1 text-[11px]">
                {(
                  [
                    ['all', 'All'],
                    ['tools', 'Tools'],
                    ['errors', 'Errors'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterStatus(k)}
                    className={cn(
                      'rounded-md px-2 py-0.5 font-medium',
                      filterStatus === k
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 hover:bg-slate-200/60 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="border-b border-slate-200 p-2 dark:border-zinc-800">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by method, tool name, or error..."
                  className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto dark:divide-zinc-800/80">
              {filteredSteps.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-400">
                  No matching JSON-RPC frames found.
                </p>
              ) : (
                filteredSteps.map((step) => {
                  const selected = activeStep?.key === step.key;
                  const latencyPct =
                    step.latencyMs !== null
                      ? Math.max(6, Math.min(100, (step.latencyMs / stats.maxLatency) * 100))
                      : 0;
                  return (
                    <button
                      key={step.key}
                      type="button"
                      onClick={() => setSelectedKey(step.key)}
                      className={cn(
                        'flex w-full flex-col gap-1.5 px-3.5 py-2.5 text-left transition-colors',
                        selected
                          ? 'bg-emerald-500/10 dark:bg-emerald-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {step.status === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          ) : step.status === 'notification' ? (
                            <Bell className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                          ) : step.status === 'pending' ? (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          )}

                          <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            {step.method}
                            {step.toolName && (
                              <span className="ml-1.5 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-700 dark:text-violet-300">
                                {step.toolName}
                              </span>
                            )}
                          </span>
                        </div>

                        <span className="shrink-0 font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                          {step.id !== null ? `id:${step.id}` : 'notif'} • {step.timestampLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 text-[11px]">
                        <div className="flex items-center gap-2 font-mono text-slate-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowUpRight className="h-3 w-3 text-sky-500" />
                            {formatBytes(step.requestBytes)}
                          </span>
                          {step.responseBytes > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowDownLeft className="h-3 w-3 text-emerald-500" />
                              {formatBytes(step.responseBytes)}
                            </span>
                          )}
                          {step.errorCode !== undefined && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              ERR {step.errorCode}
                            </span>
                          )}
                        </div>

                        {step.latencyMs !== null && (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
                              <div
                                style={{ width: `${latencyPct}%` }}
                                className={cn(
                                  'h-full rounded-full',
                                  step.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
                                )}
                              />
                            </div>
                            <span className="w-12 text-right font-mono text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                              {step.latencyMs}ms
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </PaneCard>
        </div>

        {/* Step Payload Inspector */}
        <div className="lg:col-span-6">
          <PaneCard
            title={
              activeStep
                ? `Inspect: ${activeStep.method}${activeStep.toolName ? ` (${activeStep.toolName})` : ''}`
                : 'Payload Inspector'
            }
            subtitle={activeStep?.id !== null && activeStep ? `id ${activeStep.id}` : undefined}
            className="min-h-[440px]"
            actions={
              activeStep && (
                <CopyButton
                  value={JSON.stringify(
                    {
                      request: activeStep.requestPayload,
                      response: activeStep.responsePayload,
                    },
                    null,
                    2
                  )}
                  label="Copy Step JSON"
                />
              )
            }
          >
            {!activeStep ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Select a step on the timeline to inspect its JSON-RPC request and response.
              </div>
            ) : (
              <div className="space-y-4 p-4">
                {activeStep.errorMessage && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    <strong>
                      Error{activeStep.errorCode !== undefined ? ` (${activeStep.errorCode})` : ''}:
                    </strong>{' '}
                    {activeStep.errorMessage}
                  </div>
                )}

                {activeStep.requestPayload && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      <span>Request / Notification</span>
                      <span className="font-mono">{formatBytes(activeStep.requestBytes)}</span>
                    </div>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                      {JSON.stringify(activeStep.requestPayload, null, 2)}
                    </pre>
                  </div>
                )}

                {activeStep.responsePayload && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      <span>Response</span>
                      <span className="font-mono">{formatBytes(activeStep.responseBytes)}</span>
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                      {JSON.stringify(activeStep.responsePayload, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
