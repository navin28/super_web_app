import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Columns2,
  Cpu,
  RotateCcw,
  Rows2,
} from 'lucide-react';
import { CopyButton, DownloadButton, SplitPaneEditor } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { DiffRequest, DiffResponse, WordSegment } from '@/workers/diff.worker';

const SAMPLE_ORIGINAL = `export async function fetchUserProfile(userId: string) {
  const res = await fetch(\`/api/users/\${userId}\`);
  if (!res.ok) {
    throw new Error("Failed to load user");
  }
  const data = await res.json();
  return {
    id: data.id,
    name: data.full_name,
    role: data.role || "viewer",
  };
}`;

const SAMPLE_MODIFIED = `export async function fetchUserProfile(
  userId: string,
  signal?: AbortSignal
): Promise<UserProfile> {
  const res = await fetch(\`/api/v2/users/\${encodeURIComponent(userId)}\`, { signal });
  if (!res.ok) {
    throw new Error(\`Failed to load user \${userId}: HTTP \${res.status}\`);
  }
  const data = (await res.json()) as RawUserRecord;
  return {
    id: data.id,
    name: data.displayName ?? data.full_name,
    role: data.role ?? "viewer",
    verified: Boolean(data.emailVerifiedAt),
  };
}`;

function RenderSegments({
  segments,
  fallback,
  kind,
}: {
  segments?: WordSegment[];
  fallback: string;
  kind: 'removed' | 'added';
}) {
  if (!segments) return <>{fallback || ' '}</>;
  return (
    <>
      {segments.map((seg, idx) =>
        seg.changed ? (
          <mark
            key={idx}
            className={cn(
              'rounded-xs px-0 text-inherit',
              kind === 'removed'
                ? 'bg-rose-500/30 dark:bg-rose-500/35'
                : 'bg-emerald-500/30 dark:bg-emerald-500/35'
            )}
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </>
  );
}

export default function CodeDiffChecker() {
  const [original, setOriginal] = useState(SAMPLE_ORIGINAL);
  const [modified, setModified] = useState(SAMPLE_MODIFIED);
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [wordLevel, setWordLevel] = useState(true);
  const [showInputs, setShowInputs] = useState(true);
  const [isComputing, setIsComputing] = useState(false);

  const [diffResult, setDiffResult] = useState<DiffResponse>({
    id: 0,
    sideBySide: [],
    unified: [],
    patch: '',
    addedLines: 0,
    removedLines: 0,
    unchangedLines: 0,
    durationMs: 0,
  });

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/diff.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<DiffResponse>) => {
      if (event.data.id === reqIdRef.current) {
        setDiffResult(event.data);
        setIsComputing(false);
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

    setIsComputing(true);
    const id = ++reqIdRef.current;
    const timer = window.setTimeout(() => {
      const payload: DiffRequest = {
        id,
        original,
        modified,
        ignoreWhitespace,
        wordLevel,
      };
      worker.postMessage(payload);
    }, 80);

    return () => window.clearTimeout(timer);
  }, [original, modified, ignoreWhitespace, wordLevel]);

  const handleSwap = () => {
    setOriginal(modified);
    setModified(original);
  };

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors',
                viewMode === 'split'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setViewMode('unified')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors',
                viewMode === 'unified'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <Rows2 className="h-3.5 w-3.5" />
              Unified
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={wordLevel}
              onChange={(e) => setWordLevel(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Word diff</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => setIgnoreWhitespace(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Ignore whitespace</span>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Swap</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInputs((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {showInputs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{showInputs ? 'Hide Editors' : 'Edit Inputs'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
            <span className="text-emerald-600 dark:text-emerald-400">
              +{diffResult.addedLines}
            </span>
            <span className="text-slate-300 dark:text-zinc-700">/</span>
            <span className="text-rose-600 dark:text-rose-400">-{diffResult.removedLines}</span>
          </span>

          <span className="hidden items-center gap-1 font-mono text-[11px] text-slate-400 sm:inline-flex dark:text-zinc-500">
            <Cpu className="h-3 w-3 text-emerald-500" />
            {isComputing ? 'Diffing…' : `${diffResult.durationMs}ms`}
          </span>

          <CopyButton value={diffResult.patch} label="Copy Patch" toastMessage="Copied unified patch" />
          <DownloadButton
            content={diffResult.patch}
            filename="changes.patch"
            label="Export .patch"
          />
        </div>
      </div>

      {/* Collapsible Dual Input Editors */}
      {showInputs && (
        <SplitPaneEditor
          minHeightClass="min-h-[240px]"
          leftTitle="Original (Before)"
          leftValue={original}
          onLeftChange={setOriginal}
          leftPlaceholder="Paste original code or LLM generation A..."
          leftActions={
            <button
              type="button"
              onClick={() => {
                setOriginal(SAMPLE_ORIGINAL);
                setModified(SAMPLE_MODIFIED);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sample</span>
            </button>
          }
          rightTitle="Modified (After / AI Refactor)"
          rightValue={modified}
          onRightChange={setModified}
          rightReadOnly={false}
          rightPlaceholder="Paste refactored code or LLM generation B..."
        />
      )}

      {/* Diff Output Viewer */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <span className="font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
            {viewMode === 'split' ? 'Side-by-Side Diff' : 'Unified Diff'}
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
            {diffResult.unchangedLines} unchanged • {diffResult.addedLines} added •{' '}
            {diffResult.removedLines} removed
          </span>
        </div>

        {diffResult.sideBySide.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 dark:text-zinc-500">
            Paste text in both editors above to inspect differences.
          </div>
        ) : viewMode === 'split' ? (
          <div className="max-h-[540px] overflow-auto font-mono text-xs">
            <table className="w-full table-fixed border-collapse">
              <tbody>
                {diffResult.sideBySide.map((row, idx) => (
                  <tr key={idx} className="border-b border-slate-100/80 dark:border-zinc-800/60">
                    {/* Left Line Number */}
                    <td
                      className={cn(
                        'w-11 select-none border-r border-slate-200/80 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-zinc-800 dark:text-zinc-600',
                        (row.type === 'removed' || row.type === 'modified') &&
                          'bg-rose-500/10 text-rose-500/80'
                      )}
                    >
                      {row.leftLineNo ?? ''}
                    </td>

                    {/* Left Code */}
                    <td
                      className={cn(
                        'w-[calc(50%-2.75rem)] whitespace-pre-wrap break-all border-r border-slate-200 px-3 py-0.5 leading-5 dark:border-zinc-800',
                        row.type === 'removed' || row.type === 'modified'
                          ? 'bg-rose-500/10 text-rose-900 dark:bg-rose-500/12 dark:text-rose-200'
                          : row.type === 'added'
                            ? 'bg-slate-50/70 dark:bg-zinc-950/40'
                            : 'text-slate-700 dark:text-zinc-300'
                      )}
                    >
                      {row.type === 'modified' ? (
                        <RenderSegments
                          segments={row.leftSegments}
                          fallback={row.leftText}
                          kind="removed"
                        />
                      ) : (
                        row.leftText || ' '
                      )}
                    </td>

                    {/* Right Line Number */}
                    <td
                      className={cn(
                        'w-11 select-none border-r border-slate-200/80 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-zinc-800 dark:text-zinc-600',
                        (row.type === 'added' || row.type === 'modified') &&
                          'bg-emerald-500/10 text-emerald-600/80 dark:text-emerald-400/80'
                      )}
                    >
                      {row.rightLineNo ?? ''}
                    </td>

                    {/* Right Code */}
                    <td
                      className={cn(
                        'w-[calc(50%-2.75rem)] whitespace-pre-wrap break-all px-3 py-0.5 leading-5',
                        row.type === 'added' || row.type === 'modified'
                          ? 'bg-emerald-500/10 text-emerald-900 dark:bg-emerald-500/12 dark:text-emerald-200'
                          : row.type === 'removed'
                            ? 'bg-slate-50/70 dark:bg-zinc-950/40'
                            : 'text-slate-700 dark:text-zinc-300'
                      )}
                    >
                      {row.type === 'modified' ? (
                        <RenderSegments
                          segments={row.rightSegments}
                          fallback={row.rightText}
                          kind="added"
                        />
                      ) : (
                        row.rightText || ' '
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="max-h-[540px] overflow-auto font-mono text-xs">
            <table className="w-full border-collapse">
              <tbody>
                {diffResult.unified.map((row, idx) => (
                  <tr
                    key={idx}
                    className={cn(
                      'border-b border-slate-100/70 dark:border-zinc-800/50',
                      row.type === 'removed' &&
                        'bg-rose-500/10 text-rose-900 dark:bg-rose-500/12 dark:text-rose-200',
                      row.type === 'added' &&
                        'bg-emerald-500/10 text-emerald-900 dark:bg-emerald-500/12 dark:text-emerald-200',
                      row.type === 'equal' && 'text-slate-700 dark:text-zinc-300'
                    )}
                  >
                    <td className="w-11 select-none border-r border-slate-200/70 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-zinc-800 dark:text-zinc-600">
                      {row.oldLineNo ?? ''}
                    </td>
                    <td className="w-11 select-none border-r border-slate-200/70 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-zinc-800 dark:text-zinc-600">
                      {row.newLineNo ?? ''}
                    </td>
                    <td className="w-6 select-none px-1.5 py-0.5 text-center font-bold">
                      {row.type === 'removed' ? '−' : row.type === 'added' ? '+' : ' '}
                    </td>
                    <td className="whitespace-pre-wrap break-all px-2 py-0.5 leading-5">
                      {row.segments && (row.type === 'removed' || row.type === 'added') ? (
                        <RenderSegments
                          segments={row.segments}
                          fallback={row.text}
                          kind={row.type}
                        />
                      ) : (
                        row.text || ' '
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
