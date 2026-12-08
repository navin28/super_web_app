import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertOctagon,
  ArrowDownUp,
  Cpu,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { CopyButton, DownloadButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/download';
import type {
  LogParseRequest,
  LogParseResponse,
  LogSeverity,
  ParsedLogEntry,
} from '@/workers/logParser.worker';

const SAMPLE_NDJSON_LOGS = [
  JSON.stringify({
    timestamp: '2026-12-08T10:14:01.102Z',
    severity: 'INFO',
    service: 'api-gateway',
    message: 'HTTP request completed',
    http: { method: 'POST', path: '/v1/mcp/tools/call', status: 200, latencyMs: 42 },
    traceId: 'tr_90a8c12f',
  }),
  JSON.stringify({
    time: 1765188842450,
    level: 40,
    name: 'worker-pool',
    msg: 'Worker queue depth exceeded soft threshold (85%)',
    queue: { depth: 34, max: 40, region: 'us-east-1' },
  }),
  JSON.stringify({
    timestamp: '2026-12-08T10:14:03.884Z',
    severity: 'ERROR',
    service: 'billing-worker',
    message: 'TypeError: Cannot read properties of undefined (reading "customerId")',
    requestId: 'req_7712b',
    user: { id: 'usr_409', tier: 'enterprise' },
    err: {
      name: 'TypeError',
      stack:
        'TypeError: Cannot read properties of undefined (reading "customerId")\n    at resolveInvoice (src/billing/invoice.ts:84:27)\n    at async processWebhook (src/billing/webhook.ts:41:18)\n    at async Worker.run (src/workers/queue.ts:112:9)',
    },
  }),
  JSON.stringify({
    receiveTimestamp: '2026-12-08T10:14:05.019Z',
    severity: 'DEBUG',
    resource: { labels: { container_name: 'duckdb-cache', cluster: 'prod-gcp-1' } },
    jsonPayload: { message: 'Evicted 14 stale arrow buffers from local heap', freedMb: 62.4 },
  }),
  JSON.stringify({
    timestamp: '2026-12-08T10:14:07.311Z',
    severity: 'FATAL',
    service: 'pg-pool',
    message: 'Connection pool exhausted after 30000ms wait',
    db: { host: 'pg-primary.internal', activeConns: 100, waiting: 47 },
  }),
  JSON.stringify({
    timestamp: '2026-12-08T10:14:09.004Z',
    severity: 'INFO',
    service: 'pg-pool',
    message: 'Replica failover succeeded; healthy connections restored',
    db: { host: 'pg-replica-2.internal', activeConns: 18 },
  }),
].join('\n');

const SEVERITY_BADGE: Record<LogSeverity, string> = {
  FATAL: 'border-rose-600/40 bg-rose-600/15 text-rose-700 dark:text-rose-300',
  ERROR: 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  WARN: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  INFO: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  DEBUG: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
  UNKNOWN: 'border-slate-300 bg-slate-100 text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
};

export default function LogViewer() {
  const { info } = useToast();
  const [rawLogs, setRawLogs] = useState(SAMPLE_NDJSON_LOGS);
  const [showRawInput, setShowRawInput] = useState(false);
  const [selectedSeverity, setSelectedSeverity] = useState<LogSeverity | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortDesc, setSortDesc] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isParsing, setIsParsing] = useState(true);
  const [parsed, setParsed] = useState<LogParseResponse>({
    id: 0,
    entries: [],
    counts: { FATAL: 0, ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0, UNKNOWN: 0 },
    malformedLines: 0,
    durationMs: 0,
  });

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/logParser.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<LogParseResponse>) => {
      if (event.data.id === reqIdRef.current) {
        setParsed(event.data);
        setIsParsing(false);
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    setIsParsing(true);
    const id = ++reqIdRef.current;
    const timer = window.setTimeout(() => {
      worker.postMessage({ id, rawText: rawLogs } satisfies LogParseRequest);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [rawLogs]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = parsed.entries.filter((entry) => {
      if (selectedSeverity !== 'ALL' && entry.severity !== selectedSeverity) return false;
      if (q && !entry.searchIndex.includes(q)) return false;
      return true;
    });
    return sortDesc ? [...list].reverse() : list;
  }, [parsed.entries, selectedSeverity, searchQuery, sortDesc]);

  const activeEntry: ParsedLogEntry | null = useMemo(() => {
    if (selectedIndex !== null) {
      const found = filteredEntries.find((e) => e.index === selectedIndex);
      if (found) return found;
    }
    return filteredEntries[0] ?? null;
  }, [filteredEntries, selectedIndex]);

  const rowVirtualizer = useVirtualizer({
    count: filteredEntries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 16,
  });

  const handleFileDrop = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    setRawLogs(text);
    setSelectedIndex(null);
    info(`Loaded ${file.name}`, `${formatBytes(file.size)} parsed locally in Web Worker`);
  };

  const filteredNdjson = useMemo(
    () => filteredEntries.map((e) => e.rawJson).join('\n'),
    [filteredEntries]
  );

  return (
    <div className="space-y-4">
      {/* Top Filters & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['ALL', 'FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG'] as const).map((sev) => {
            const count =
              sev === 'ALL' ? parsed.entries.length : parsed.counts[sev];
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSelectedSeverity(sev)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors',
                  selectedSeverity === sev
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800'
                )}
              >
                <span>{sev}</span>
                <span className="opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortDesc((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            <span>{sortDesc ? 'Newest first' : 'Oldest first'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRawInput((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-500" />
            <span>{showRawInput ? 'Hide Input / Dropzone' : 'Paste / Drop Logs'}</span>
          </button>

          <DownloadButton
            content={filteredNdjson}
            filename="filtered-logs.ndjson"
            mimeType="application/x-ndjson;charset=utf-8"
            disabled={filteredEntries.length === 0}
            label="Export NDJSON"
          />
        </div>
      </div>

      {/* Collapsible Dropzone + Raw Paste Area */}
      {showRawInput && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Dropzone
              multiple={false}
              compact
              accept=".log,.ndjson,.jsonl,.json,.txt"
              onFilesSelected={handleFileDrop}
              title="Drop NDJSON / CloudWatch / Docker log file"
              description="Parsed off-main-thread inside a Web Worker."
              className="h-full"
            />
          </div>
          <div className="lg:col-span-8">
            <PaneCard
              title="Raw NDJSON / Structured Log Input"
              className="min-h-[180px]"
              actions={
                <button
                  type="button"
                  onClick={() => setRawLogs(SAMPLE_NDJSON_LOGS)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Sample</span>
                </button>
              }
            >
              <textarea
                value={rawLogs}
                onChange={(e) => setRawLogs(e.target.value)}
                rows={6}
                spellCheck={false}
                placeholder='Paste CloudWatch, GCP, Docker, or Pino JSON log lines...'
                className="w-full resize-y bg-transparent p-3 font-mono text-xs text-slate-800 focus:outline-none dark:text-zinc-200"
              />
            </PaneCard>
          </div>
        </div>
      )}

      {/* Main Split: Virtualized Log Stream + Flattened Field & Stack Trace Inspector */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PaneCard
            title="Virtualized Log Stream"
            subtitle={
              isParsing
                ? 'Worker parsing…'
                : `${filteredEntries.length.toLocaleString()} shown • ${parsed.durationMs}ms`
            }
            className="h-[540px]"
            footer={
              <>
                <span className="inline-flex items-center gap-1">
                  <Cpu className="h-3 w-3 text-emerald-500" />
                  Web Worker + Virtualizer
                </span>
                <span>
                  {parsed.malformedLines > 0
                    ? `${parsed.malformedLines} non-JSON lines skipped`
                    : 'All lines valid JSON'}
                </span>
              </>
            }
          >
            <div className="flex h-full flex-col">
              <div className="border-b border-slate-200 p-2 dark:border-zinc-800">
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by message, service, or flattened field (e.g. http.status=200)..."
                    className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div ref={scrollRef} className="flex-1 overflow-y-auto font-mono text-xs">
                {filteredEntries.length === 0 ? (
                  <p className="p-10 text-center font-sans text-xs text-slate-400">
                    No logs match the current severity or search filter.
                  </p>
                ) : (
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      position: 'relative',
                      width: '100%',
                    }}
                  >
                    {rowVirtualizer.getVirtualItems().map((vRow) => {
                      const entry = filteredEntries[vRow.index];
                      const active = activeEntry?.index === entry.index;
                      return (
                        <button
                          key={entry.index}
                          type="button"
                          onClick={() => setSelectedIndex(entry.index)}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: `${vRow.size}px`,
                            transform: `translateY(${vRow.start}px)`,
                          }}
                          className={cn(
                            'flex items-center gap-2.5 border-b border-slate-100 px-3 text-left transition-colors dark:border-zinc-800/70',
                            active
                              ? 'bg-emerald-500/12 dark:bg-emerald-500/15'
                              : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                          )}
                        >
                          <span className="w-32 shrink-0 truncate text-[10px] text-slate-400 dark:text-zinc-500">
                            {entry.timestamp}
                          </span>
                          <span
                            className={cn(
                              'w-14 shrink-0 rounded border px-1.5 py-0.5 text-center text-[10px] font-semibold',
                              SEVERITY_BADGE[entry.severity]
                            )}
                          >
                            {entry.severity}
                          </span>
                          <span className="w-24 shrink-0 truncate text-[11px] text-violet-600 dark:text-violet-400">
                            {entry.service}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-zinc-200">
                            {entry.message}
                          </span>
                          {entry.stackTrace && (
                            <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </PaneCard>
        </div>

        {/* Right: Flattened Fields & Stack Trace Highlighter */}
        <div className="lg:col-span-5">
          <PaneCard
            title="Flattened Event Inspector"
            subtitle={activeEntry ? `${Object.keys(activeEntry.flatFields).length} fields` : undefined}
            className="h-[540px]"
            actions={
              activeEntry && (
                <CopyButton
                  value={JSON.stringify(JSON.parse(activeEntry.rawJson), null, 2)}
                  label="Copy JSON"
                />
              )
            }
          >
            {!activeEntry ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Select a log entry on the left to inspect flattened nested fields and stack traces.
              </div>
            ) : (
              <div className="space-y-4 p-4">
                {activeEntry.stackTrace && (
                  <div className="overflow-hidden rounded-xl border border-rose-500/35 bg-rose-950/90 text-rose-100">
                    <div className="border-b border-rose-500/30 bg-rose-500/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-rose-200">
                      Highlighted Stack Trace
                    </div>
                    <pre className="max-h-44 overflow-auto p-3 font-mono text-[11px] leading-relaxed">
                      {activeEntry.stackTrace.split('\n').map((line, i) => (
                        <div
                          key={i}
                          className={cn(
                            i === 0
                              ? 'font-semibold text-rose-300'
                              : /\bsrc\/|\bapp\//.test(line)
                                ? 'bg-amber-400/15 text-amber-200'
                                : 'text-rose-100/80'
                          )}
                        >
                          {line}
                        </div>
                      ))}
                    </pre>
                  </div>
                )}

                <div>
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    Flattened Fields (dot-notation)
                  </h4>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-zinc-800 dark:border-zinc-800">
                    {Object.entries(activeEntry.flatFields).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-start justify-between gap-3 px-3 py-1.5 font-mono text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => setSearchQuery(`${k}=${v}`)}
                          title="Click to filter stream by this field value"
                          className="shrink-0 text-left font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          {k}
                        </button>
                        <span className="break-all text-right text-slate-700 dark:text-zinc-300">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
