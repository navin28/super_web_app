import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cpu,
  FileDiff,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { SchemaAuditRequest, SchemaAuditResponse } from '@/workers/schemaAudit.worker';

const SAMPLE_TOOLS_LIST = JSON.stringify(
  {
    jsonrpc: '2.0',
    id: 2,
    result: {
      tools: [
        {
          name: 'search_repository_code_and_issues',
          description:
            'This tool allows you to perform a comprehensive full-text semantic and lexical search across all repositories, branches, pull requests, discussions, and issue trackers in the connected organization. Please note that you should always provide at least one filter such as repository name, file extension, author handle, or date range in order to avoid hitting rate limits or returning overly broad results.',
          inputSchema: {
            $schema: 'http://json-schema.org/draft-07/schema#',
            title: 'SearchRepositoryCodeAndIssuesInput',
            type: 'object',
            additionalProperties: true,
            properties: {
              query: {
                type: 'string',
                title: 'Query',
                description: 'The search query string to search for across repositories.',
                examples: ['is:issue label:bug', 'function authenticateUser'],
              },
              repository: {
                type: 'string',
                description: 'repository',
                examples: ['org/web-app'],
              },
              branch: {
                type: 'string',
                description: 'The branch name to scope the search query to when searching source code files.',
              },
              includeArchived: {
                type: 'boolean',
                description: 'Please note that setting this to true will also scan archived repositories.',
              },
              maxResults: {
                type: 'integer',
                description: 'Maximum number of results to return per page (between 1 and 100).',
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'read_file',
          description: 'Read UTF-8 contents of a file at a relative workspace path.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Relative path from workspace root' },
            },
            required: ['path'],
          },
        },
        {
          name: 'create_deployment_release',
          description:
            'Use this tool to trigger a brand new production or staging deployment release pipeline for a specified microservice. Please note that this action is potentially destructive and will roll out new container images to the target Kubernetes cluster immediately after validation completes.',
          inputSchema: {
            type: 'object',
            properties: {
              service: { type: 'string', description: 'service' },
              environment: {
                type: 'string',
                enum: ['staging', 'production'],
                description: 'Target deployment environment (staging or production).',
              },
              gitSha: { type: 'string', description: 'Commit SHA to deploy' },
              dryRun: {
                type: 'boolean',
                description: 'In order to preview changes without applying manifests, set this to true.',
              },
            },
            required: ['service', 'environment', 'gitSha'],
          },
        },
      ],
    },
  },
  null,
  2
);

export default function SchemaTokenAuditor() {
  const [rawJson, setRawJson] = useState(SAMPLE_TOOLS_LIST);
  const [activeTab, setActiveTab] = useState<'audit' | 'diff'>('audit');
  const [isAuditing, setIsAuditing] = useState(true);
  const [result, setResult] = useState<SchemaAuditResponse | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/schemaAudit.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<SchemaAuditResponse>) => {
      if (event.data.id === reqIdRef.current) {
        setResult(event.data);
        setIsAuditing(false);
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
    setIsAuditing(true);
    const id = ++reqIdRef.current;
    const timer = window.setTimeout(() => {
      worker.postMessage({ id, rawJson } satisfies SchemaAuditRequest);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawJson]);

  const maxToolTokens = result?.tools.reduce((m, t) => Math.max(m, t.originalTokens), 1) ?? 1;
  const flaggedCount = result?.tools.filter((t) => t.severity !== 'ok').length ?? 0;
  // Illustrative 10-turn conversation overhead at $3 / 1M input tokens (Claude Sonnet class)
  const tenTurnCost = result ? ((result.totalOriginalTokens * 10) / 1_000_000) * 3.0 : 0;

  return (
    <div className="space-y-4">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            Schema Tokens / Turn
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-zinc-50">
            {result?.ok ? result.totalOriginalTokens.toLocaleString() : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {result?.ok ? `${result.tools.length} tool(s) • o200k_base` : 'waiting for JSON'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            10-Turn Overhead (@ $3/1M)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-sky-400">
            {result?.ok ? `$${tenTurnCost.toFixed(4)}` : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {result?.ok ? `${(result.totalOriginalTokens * 10).toLocaleString()} cumulative tok` : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            Flagged Tools
          </p>
          <p
            className={cn(
              'mt-1 font-mono text-xl font-bold',
              flaggedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
            )}
          >
            {result?.ok ? flaggedCount : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            verbose / wide / redundant
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            Compact-Rewrite Savings
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {result?.ok ? `-${result.savedTokens.toLocaleString()} tok` : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {result?.ok ? `${result.savedPercent}% reduction per turn` : ''}
          </p>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Input MCP tools/list JSON */}
        <div className="lg:col-span-5">
          <PaneCard
            title="MCP tools/list Payload"
            subtitle={isAuditing ? 'Worker auditing…' : `${result?.durationMs ?? 0}ms`}
            className="min-h-[520px]"
            actions={
              <button
                type="button"
                onClick={() => setRawJson(SAMPLE_TOOLS_LIST)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
            }
            footer={
              <>
                <span className="inline-flex items-center gap-1">
                  <Cpu className="h-3 w-3 text-emerald-500" />
                  Web Worker BPE
                </span>
                <span>{rawJson.length.toLocaleString()} chars</span>
              </>
            }
          >
            <textarea
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='Paste MCP tools/list JSON payload ({"result":{"tools":[...]}} or {"tools":[...]})...'
              spellCheck={false}
              className="h-full min-h-[440px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>

        {/* Right: Per-Tool Audit Table OR Compact-Rewrite Diff */}
        <div className="lg:col-span-7">
          <PaneCard
            title={activeTab === 'audit' ? 'Per-Tool Token Audit' : 'Compact-Rewrite Diff'}
            className="min-h-[520px]"
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-950">
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium',
                      activeTab === 'audit'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-zinc-400'
                    )}
                  >
                    <BarChart3 className="h-3 w-3" />
                    Breakdown
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('diff')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium',
                      activeTab === 'diff'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-zinc-400'
                    )}
                  >
                    <FileDiff className="h-3 w-3" />
                    Compact Diff
                  </button>
                </div>

                {result?.ok && (
                  <>
                    <CopyButton
                      value={result.compactedJson}
                      label="Copy Compact"
                      toastMessage={`Copied compacted schema (-${result.savedTokens} tokens)`}
                    />
                    <DownloadButton
                      content={result.compactedJson}
                      filename="mcp-tools-compact.json"
                      mimeType="application/json;charset=utf-8"
                      label="Export"
                    />
                  </>
                )}
              </div>
            }
          >
            {!result ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Initializing BPE tokenizer worker...
              </div>
            ) : !result.ok ? (
              <div className="p-5 font-mono text-xs text-rose-500">{result.error}</div>
            ) : activeTab === 'audit' ? (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {result.tools.map((tool) => {
                  const barPct = Math.max(4, (tool.originalTokens / maxToolTokens) * 100);
                  return (
                    <div key={tool.name} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {tool.severity === 'bloat' ? (
                            <AlertTriangle className="h-4 w-4 text-rose-500" />
                          ) : tool.severity === 'warn' ? (
                            <Sparkles className="h-4 w-4 text-amber-500" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          )}
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            {tool.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="font-semibold text-slate-800 dark:text-zinc-200">
                            {tool.originalTokens} tok
                          </span>
                          {tool.savedTokens > 0 && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              → {tool.compactTokens} tok (-{tool.savedTokens})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                        <div
                          style={{ width: `${barPct}%` }}
                          className={cn(
                            'h-full rounded-full transition-all',
                            tool.severity === 'bloat'
                              ? 'bg-rose-500'
                              : tool.severity === 'warn'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          )}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap gap-1.5">
                          {tool.flags.length === 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Lean schema
                            </span>
                          ) : (
                            tool.flags.map((flag) => (
                              <span
                                key={flag}
                                className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300"
                              >
                                {flag}
                              </span>
                            ))
                          )}
                        </div>
                        <span className="font-mono text-slate-400 dark:text-zinc-500">
                          {tool.propertyCount} props • {tool.descriptionChars} desc chars
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="max-h-[460px] overflow-auto font-mono text-xs">
                <table className="w-full border-collapse">
                  <tbody>
                    {result.diffLines.map((line, idx) => (
                      <tr
                        key={idx}
                        className={cn(
                          line.type === 'removed' &&
                            'bg-rose-500/10 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200',
                          line.type === 'added' &&
                            'bg-emerald-500/10 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200',
                          line.type === 'equal' && 'text-slate-600 dark:text-zinc-400'
                        )}
                      >
                        <td className="w-6 select-none px-2 py-0.5 text-center font-bold opacity-70">
                          {line.type === 'removed' ? '−' : line.type === 'added' ? '+' : ' '}
                        </td>
                        <td className="whitespace-pre-wrap break-all px-2 py-0.5 leading-5">
                          {line.text || ' '}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
