import { useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Cpu, RotateCcw, Trash2 } from 'lucide-react';
import { CopyButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TokenizeRequest, TokenizeResponse } from '@/workers/tokenizer.worker';

interface ModelSpec {
  id: string;
  provider: 'Claude' | 'Gemini' | 'OpenAI';
  name: string;
  contextWindow: number;
  inputPer1M: number;
  outputPer1M: number;
  /** Relative tokenizer ratio vs o200k_base BPE for cross-provider estimates */
  tokenMultiplier: number;
}

const MODELS: ModelSpec[] = [
  {
    id: 'claude-sonnet-4',
    provider: 'Claude',
    name: 'Claude Sonnet 4',
    contextWindow: 200_000,
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    tokenMultiplier: 1.06,
  },
  {
    id: 'claude-opus-4',
    provider: 'Claude',
    name: 'Claude Opus 4',
    contextWindow: 200_000,
    inputPer1M: 15.0,
    outputPer1M: 75.0,
    tokenMultiplier: 1.06,
  },
  {
    id: 'claude-haiku-3.5',
    provider: 'Claude',
    name: 'Claude Haiku 3.5',
    contextWindow: 200_000,
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    tokenMultiplier: 1.06,
  },
  {
    id: 'gemini-2.5-pro',
    provider: 'Gemini',
    name: 'Gemini 2.5 Pro',
    contextWindow: 1_000_000,
    inputPer1M: 1.25,
    outputPer1M: 10.0,
    tokenMultiplier: 1.02,
  },
  {
    id: 'gemini-2.5-flash',
    provider: 'Gemini',
    name: 'Gemini 2.5 Flash',
    contextWindow: 1_000_000,
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    tokenMultiplier: 1.02,
  },
  {
    id: 'gpt-4.1',
    provider: 'OpenAI',
    name: 'GPT-4.1',
    contextWindow: 1_000_000,
    inputPer1M: 2.0,
    outputPer1M: 8.0,
    tokenMultiplier: 1.0,
  },
  {
    id: 'gpt-4o',
    provider: 'OpenAI',
    name: 'GPT-4o',
    contextWindow: 128_000,
    inputPer1M: 2.5,
    outputPer1M: 10.0,
    tokenMultiplier: 1.0,
  },
  {
    id: 'o3-mini',
    provider: 'OpenAI',
    name: 'o3-mini',
    contextWindow: 200_000,
    inputPer1M: 1.1,
    outputPer1M: 4.4,
    tokenMultiplier: 1.0,
  },
];

const SAMPLE_SYSTEM = `You are a senior TypeScript & React engineer working inside a 100% client-side developer suite.
Follow these strict rules:
1. Never introduce backend dependencies or network telemetry.
2. Keep heavy computation inside Web Workers.
3. Produce minimal, type-safe, accessible UI components.`;

const SAMPLE_TOOLS = JSON.stringify(
  [
    {
      name: 'read_file',
      description: 'Read UTF-8 contents of a file in the active workspace.',
      input_schema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative workspace file path' },
          startLine: { type: 'integer' },
          endLine: { type: 'integer' },
        },
        required: ['path'],
      },
    },
    {
      name: 'run_tests',
      description: 'Execute unit tests for a target module and return stdout/stderr.',
      input_schema: {
        type: 'object',
        properties: {
          pattern: { type: 'string' },
          watch: { type: 'boolean', default: false },
        },
      },
    },
  ],
  null,
  2
);

const SAMPLE_USER = `Refactor our CSV parser so files over 50MB stream in chunks inside a Web Worker without blocking scroll events. Include progress percentage callbacks and cancellation via AbortController.`;

function formatUsd(cost: number): string {
  if (cost === 0) return '$0.0000';
  if (cost < 0.0001) return '< $0.0001';
  if (cost < 0.01) return `$${cost.toFixed(5)}`;
  return `$${cost.toFixed(4)}`;
}

export default function TokenCounter() {
  const [systemPrompt, setSystemPrompt] = useState(SAMPLE_SYSTEM);
  const [toolSchemas, setToolSchemas] = useState(SAMPLE_TOOLS);
  const [userContext, setUserContext] = useState(SAMPLE_USER);
  const [encoding, setEncoding] = useState<'o200k_base' | 'cl100k_base'>('o200k_base');
  const [selectedModelId, setSelectedModelId] = useState<string>('claude-sonnet-4');
  const [expectedOutputTokens, setExpectedOutputTokens] = useState<number>(1500);

  const [counts, setCounts] = useState<TokenizeResponse>({
    id: 0,
    encoding: 'o200k_base',
    systemTokens: 0,
    toolTokens: 0,
    userTokens: 0,
    totalTokens: 0,
    durationMs: 0,
  });
  const [isTokenizing, setIsTokenizing] = useState(true);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/tokenizer.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<TokenizeResponse>) => {
      if (event.data.id === reqIdRef.current) {
        setCounts(event.data);
        setIsTokenizing(false);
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

    setIsTokenizing(true);
    const id = ++reqIdRef.current;
    const timer = window.setTimeout(() => {
      const payload: TokenizeRequest = {
        id,
        encoding,
        systemPrompt,
        toolSchemas,
        userContext,
      };
      worker.postMessage(payload);
    }, 90);

    return () => window.clearTimeout(timer);
  }, [encoding, systemPrompt, toolSchemas, userContext]);

  const activeModel = useMemo(
    () => MODELS.find((m) => m.id === selectedModelId) ?? MODELS[0],
    [selectedModelId]
  );

  const scaled = useMemo(() => {
    const mult = activeModel.tokenMultiplier;
    const system = Math.round(counts.systemTokens * mult);
    const tools = Math.round(counts.toolTokens * mult);
    const user = Math.round(counts.userTokens * mult);
    const total = system + tools + user;
    const pctOfWindow = (total / activeModel.contextWindow) * 100;
    const base = Math.max(1, total);
    return {
      system,
      tools,
      user,
      total,
      pctOfWindow,
      systemShare: (system / base) * 100,
      toolsShare: (tools / base) * 100,
      userShare: (user / base) * 100,
    };
  }, [counts, activeModel]);

  const summaryMarkdown = useMemo(() => {
    const inputCost = (scaled.total / 1_000_000) * activeModel.inputPer1M;
    const outputCost = (expectedOutputTokens / 1_000_000) * activeModel.outputPer1M;
    return [
      `Model: ${activeModel.name} (${encoding})`,
      `System Prompt: ${scaled.system.toLocaleString()} tokens`,
      `Tool Schemas:  ${scaled.tools.toLocaleString()} tokens`,
      `User Context:  ${scaled.user.toLocaleString()} tokens`,
      `Total Input:   ${scaled.total.toLocaleString()} / ${activeModel.contextWindow.toLocaleString()} (${scaled.pctOfWindow.toFixed(2)}%)`,
      `Est. Cost:     ${formatUsd(inputCost + outputCost)} (in: ${formatUsd(inputCost)}, out @ ${expectedOutputTokens.toLocaleString()} tok: ${formatUsd(outputCost)})`,
    ].join('\n');
  }, [scaled, activeModel, encoding, expectedOutputTokens]);

  return (
    <div className="space-y-5">
      {/* Top Controls & Stacked Visualizer */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
              Context Breakdown
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
              <Cpu className="h-3 w-3" />
              {isTokenizing ? 'Worker encoding…' : `Worker ${counts.durationMs}ms`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="BPE Tokenizer Encoding"
              value={encoding}
              onChange={(e) => setEncoding(e.target.value as 'o200k_base' | 'cl100k_base')}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="o200k_base">o200k_base (GPT-4o / 4.1)</option>
              <option value="cl100k_base">cl100k_base (Classic BPE)</option>
            </select>

            <CopyButton value={summaryMarkdown} label="Copy Summary" toastMessage="Copied token breakdown" />

            <button
              type="button"
              onClick={() => {
                setSystemPrompt(SAMPLE_SYSTEM);
                setToolSchemas(SAMPLE_TOOLS);
                setUserContext(SAMPLE_USER);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sample</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSystemPrompt('');
                setToolSchemas('');
                setUserContext('');
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-500 hover:text-rose-600 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Visual Stacked Bar: Prompt Composition */}
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-slate-900 dark:text-zinc-50">
                {scaled.total.toLocaleString()}
              </span>
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                input tokens ({activeModel.name})
              </span>
            </div>
            <span
              className={cn(
                'font-mono text-xs font-medium',
                scaled.pctOfWindow > 95
                  ? 'text-rose-500'
                  : scaled.pctOfWindow > 75
                    ? 'text-amber-500'
                    : 'text-slate-500 dark:text-zinc-400'
              )}
            >
              {scaled.pctOfWindow.toFixed(2)}% of{' '}
              {(activeModel.contextWindow / 1000).toLocaleString()}k context window
            </span>
          </div>

          {/* Relative Prompt Share Bar */}
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            {scaled.total > 0 && (
              <>
                <div
                  style={{ width: `${scaled.systemShare}%` }}
                  title={`System Prompt: ${scaled.system.toLocaleString()} tokens (${scaled.systemShare.toFixed(1)}%)`}
                  className="bg-violet-500 transition-all duration-300"
                />
                <div
                  style={{ width: `${scaled.toolsShare}%` }}
                  title={`Tool Schemas: ${scaled.tools.toLocaleString()} tokens (${scaled.toolsShare.toFixed(1)}%)`}
                  className="bg-sky-500 transition-all duration-300"
                />
                <div
                  style={{ width: `${scaled.userShare}%` }}
                  title={`User Context: ${scaled.user.toLocaleString()} tokens (${scaled.userShare.toFixed(1)}%)`}
                  className="bg-emerald-500 transition-all duration-300"
                />
              </>
            )}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
              System Prompt:{' '}
              <strong className="font-mono">{scaled.system.toLocaleString()}</strong> (
              {scaled.total ? scaled.systemShare.toFixed(1) : '0.0'}%)
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
              Tool Schemas:{' '}
              <strong className="font-mono">{scaled.tools.toLocaleString()}</strong> (
              {scaled.total ? scaled.toolsShare.toFixed(1) : '0.0'}%)
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              User Context:{' '}
              <strong className="font-mono">{scaled.user.toLocaleString()}</strong> (
              {scaled.total ? scaled.userShare.toFixed(1) : '0.0'}%)
            </span>
          </div>
        </div>
      </div>

      {/* Three Context Panes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <PaneCard
          title="System Prompt"
          subtitle={`${counts.systemTokens.toLocaleString()} base tok`}
          className="min-h-[260px]"
          footer={
            <>
              <span className="text-violet-500">System</span>
              <span>{systemPrompt.length.toLocaleString()} chars</span>
            </>
          }
        >
          <textarea
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="Paste system instructions, CLAUDE.md, or persona prompt..."
            spellCheck={false}
            className="h-full min-h-[190px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-600"
          />
        </PaneCard>

        <PaneCard
          title="Tool Schemas / MCP"
          subtitle={`${counts.toolTokens.toLocaleString()} base tok`}
          className="min-h-[260px]"
          footer={
            <>
              <span className="text-sky-500">Tools</span>
              <span>{toolSchemas.length.toLocaleString()} chars</span>
            </>
          }
        >
          <textarea
            value={toolSchemas}
            onChange={(e) => setToolSchemas(e.target.value)}
            placeholder="Paste function calling / MCP tools/list JSON schemas..."
            spellCheck={false}
            className="h-full min-h-[190px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-600"
          />
        </PaneCard>

        <PaneCard
          title="User Context"
          subtitle={`${counts.userTokens.toLocaleString()} base tok`}
          className="min-h-[260px]"
          footer={
            <>
              <span className="text-emerald-500">User</span>
              <span>{userContext.length.toLocaleString()} chars</span>
            </>
          }
        >
          <textarea
            value={userContext}
            onChange={(e) => setUserContext(e.target.value)}
            placeholder="Paste codebase files, conversation history, or user prompt..."
            spellCheck={false}
            className="h-full min-h-[190px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-600"
          />
        </PaneCard>
      </div>

      {/* Multi-Provider Cost & Context Matrix */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-emerald-500" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
              Model Cost &amp; Context Comparison (Click row to focus bar)
            </h3>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <span>Expected output tokens:</span>
            <input
              type="number"
              min={0}
              max={128000}
              step={250}
              value={expectedOutputTokens}
              onChange={(e) => setExpectedOutputTokens(Math.max(0, Number(e.target.value) || 0))}
              className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-2 font-medium">Model</th>
                <th className="px-4 py-2 font-medium">Window</th>
                <th className="px-4 py-2 text-right font-medium">Est. Input Tok</th>
                <th className="px-4 py-2 text-right font-medium">Input Cost</th>
                <th className="px-4 py-2 text-right font-medium">Output Cost</th>
                <th className="px-4 py-2 text-right font-medium">Total / Call</th>
                <th className="px-4 py-2 text-right font-medium">Window Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono dark:divide-zinc-800/80">
              {MODELS.map((model) => {
                const estTokens = Math.round(counts.totalTokens * model.tokenMultiplier);
                const inCost = (estTokens / 1_000_000) * model.inputPer1M;
                const outCost = (expectedOutputTokens / 1_000_000) * model.outputPer1M;
                const totalCost = inCost + outCost;
                const usedPct = (estTokens / model.contextWindow) * 100;
                const selected = model.id === activeModel.id;

                return (
                  <tr
                    key={model.id}
                    onClick={() => setSelectedModelId(model.id)}
                    className={cn(
                      'cursor-pointer transition-colors',
                      selected
                        ? 'bg-emerald-500/10 dark:bg-emerald-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                    )}
                  >
                    <td className="px-4 py-2.5 font-sans">
                      <span className="font-medium text-slate-900 dark:text-zinc-100">
                        {model.name}
                      </span>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                        {model.provider}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-zinc-400">
                      {(model.contextWindow / 1000).toLocaleString()}k
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-800 dark:text-zinc-200">
                      {estTokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 dark:text-zinc-400">
                      {formatUsd(inCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 dark:text-zinc-400">
                      {formatUsd(outCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatUsd(totalCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-500 dark:text-zinc-400">
                      {usedPct.toFixed(2)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
