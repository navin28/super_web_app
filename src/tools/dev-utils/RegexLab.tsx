import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Cpu, Sparkles } from 'lucide-react';
import { CopyButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { RegexWorkerRequest, RegexWorkerResponse } from '@/workers/regex.worker';

interface RegexPreset {
  label: string;
  pattern: string;
  flags: string;
  sample: string;
}

const REGEX_PRESETS: RegexPreset[] = [
  {
    label: 'SemVer',
    pattern: 'v?(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?',
    flags: 'gm',
    sample: `Releases:\nv1.0.0\n2.14.3-rc.1\n0.9.12-alpha.2\ninvalid: 01.2.3\nv19.0.6`,
  },
  {
    label: 'IPv4',
    pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\b',
    flags: 'g',
    sample: `Allowed hosts: 192.168.1.1, 10.0.42.18, 203.0.113.5\nInvalid: 999.12.0.1, 256.0.0.1`,
  },
  {
    label: 'IPv6',
    pattern: '\\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}\\b',
    flags: 'g',
    sample: `Primary: 2001:0db8:85a3:0000:0000:8a2e:0370:7334\nCompressed: 2001:db8::1\nLocal: fe80::1ff:fe23:4567:890a`,
  },
  {
    label: 'ISO-8601 Date',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])(?:T(?<time>\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})))?',
    flags: 'g',
    sample: `Events:\n2026-12-08T10:15:30.250Z started\n2026-12-09T14:00:00+05:30 deployed\n2026-02-28 archived`,
  },
  {
    label: 'UUID',
    pattern: '\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\\b',
    flags: 'g',
    sample: `trace_id=550e8400-e29b-41d4-a716-446655440000\nrequest_id=0193a8b4-7c21-7e90-8a1b-9c0d1e2f3a4b\nnot-a-uuid=12345`,
  },
  {
    label: 'Email',
    pattern: '(?<user>[a-zA-Z0-9._%+-]+)@(?<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: 'g',
    sample: `Contacts: alice.chen@localforge.cc, ops+alerts@acme.io, bad@@email`,
  },
];

const ALL_FLAGS = ['g', 'i', 'm', 's', 'u'] as const;

export default function RegexLab() {
  const [pattern, setPattern] = useState(REGEX_PRESETS[0].pattern);
  const [flags, setFlags] = useState(REGEX_PRESETS[0].flags);
  const [testText, setTestText] = useState(REGEX_PRESETS[0].sample);
  const [replacement, setReplacement] = useState('');
  const [rightTab, setRightTab] = useState<'groups' | 'replace'>('groups');
  const [isRunning, setIsRunning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const [result, setResult] = useState<RegexWorkerResponse>({
    id: 0,
    ok: true,
    matches: [],
    truncated: false,
    replacedText: '',
    durationMs: 0,
  });

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const timeoutRef = useRef<number | null>(null);

  const spawnWorker = () => {
    workerRef.current?.terminate();
    const worker = new Worker(new URL('../../workers/regex.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => {
      if (event.data.id === reqIdRef.current) {
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
        setResult(event.data);
        setIsRunning(false);
        setTimedOut(false);
      }
    };
    workerRef.current = worker;
    return worker;
  };

  useEffect(() => {
    spawnWorker();
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      workerRef.current?.terminate();
    };
  }, []);

  useEffect(() => {
    const worker = workerRef.current ?? spawnWorker();
    setIsRunning(true);
    setTimedOut(false);
    const id = ++reqIdRef.current;

    const debounce = window.setTimeout(() => {
      // Guard against catastrophic backtracking by terminating slow worker after 1.5s
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => {
        if (reqIdRef.current === id) {
          spawnWorker();
          setIsRunning(false);
          setTimedOut(true);
        }
      }, 1500);

      worker.postMessage({
        id,
        pattern,
        flags,
        text: testText,
        replacement,
      } satisfies RegexWorkerRequest);
    }, 60);

    return () => window.clearTimeout(debounce);
  }, [pattern, flags, testText, replacement]);

  const toggleFlag = (flag: string) => {
    setFlags((prev) => (prev.includes(flag) ? prev.replace(flag, '') : prev + flag));
  };

  const highlightedParts = useMemo(() => {
    if (!result.ok || result.matches.length === 0) {
      return [{ text: testText, matchIdx: -1 }];
    }
    const parts: Array<{ text: string; matchIdx: number }> = [];
    let cursor = 0;
    result.matches.forEach((m, idx) => {
      if (m.index > cursor) {
        parts.push({ text: testText.slice(cursor, m.index), matchIdx: -1 });
      }
      if (m.end > m.index) {
        parts.push({ text: testText.slice(m.index, m.end), matchIdx: idx });
      }
      cursor = Math.max(cursor, m.end);
    });
    if (cursor < testText.length) {
      parts.push({ text: testText.slice(cursor), matchIdx: -1 });
    }
    return parts;
  }, [testText, result]);

  return (
    <div className="space-y-4">
      {/* Pattern Input + Flags + Presets */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[260px] flex-1 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950">
            <span className="select-none text-slate-400">/</span>
            <input
              type="text"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="Enter regular expression..."
              spellCheck={false}
              className="mx-1.5 w-full bg-transparent text-slate-900 focus:outline-none dark:text-zinc-100"
            />
            <span className="select-none text-slate-400">/{flags}</span>
          </div>

          {/* Flags */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {ALL_FLAGS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => toggleFlag(f)}
                title={`Toggle /${f} flag`}
                className={cn(
                  'rounded-md px-2 py-1 font-semibold transition-colors',
                  flags.includes(f)
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300'
                )}
              >
                {f}
              </button>
            ))}
          </div>

          <CopyButton value={`/${pattern}/${flags}`} label="Copy Regex" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400 dark:text-zinc-500">Presets:</span>
            {REGEX_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setPattern(p.pattern);
                  setFlags(p.flags);
                  setTestText(p.sample);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600 transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
              >
                {p.label}
              </button>
            ))}
          </div>

          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
            <Cpu className="h-3.5 w-3.5 text-emerald-500" />
            {isRunning
              ? 'Worker running…'
              : `${result.matches.length}${result.truncated ? '+' : ''} match(es) • ${result.durationMs}ms`}
          </span>
        </div>
      </div>

      {/* Error or ReDoS Timeout Alert */}
      {(timedOut || !result.ok) && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            {timedOut
              ? 'Regex execution exceeded 1.5s (possible catastrophic backtracking) — Web Worker terminated safely.'
              : result.error}
          </span>
        </div>
      )}

      {/* Main Split: Test String & Highlights + Capture Groups / Replace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <PaneCard title="Test String" subtitle={`${testText.length} chars`} className="min-h-[210px]">
            <textarea
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              rows={7}
              spellCheck={false}
              placeholder="Paste text to test against your regular expression..."
              className="w-full resize-y bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>

          <PaneCard
            title="Live Match Highlighting"
            subtitle={`${result.matches.length} highlighted`}
            className="min-h-[220px]"
          >
            <pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-6 text-slate-800 dark:text-zinc-200">
              {highlightedParts.map((part, i) =>
                part.matchIdx >= 0 ? (
                  <mark
                    key={i}
                    title={`Match #${part.matchIdx + 1}`}
                    className={cn(
                      'rounded-xs px-0.5 text-inherit ring-1',
                      part.matchIdx % 2 === 0
                        ? 'bg-emerald-500/25 ring-emerald-500/40 dark:bg-emerald-500/30'
                        : 'bg-sky-500/25 ring-sky-500/40 dark:bg-sky-500/30'
                    )}
                  >
                    {part.text}
                  </mark>
                ) : (
                  <span key={i}>{part.text}</span>
                )
              )}
            </pre>
          </PaneCard>
        </div>

        {/* Right: Capture Groups & Replace Preview */}
        <div className="lg:col-span-5">
          <PaneCard
            title={rightTab === 'groups' ? 'Capture Group Inspector' : 'Replace Preview'}
            className="h-full min-h-[446px]"
            actions={
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-950">
                <button
                  type="button"
                  onClick={() => setRightTab('groups')}
                  className={cn(
                    'rounded-md px-2 py-0.5 font-medium',
                    rightTab === 'groups'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-zinc-400'
                  )}
                >
                  Groups ({result.matches.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('replace')}
                  className={cn(
                    'rounded-md px-2 py-0.5 font-medium',
                    rightTab === 'replace'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-zinc-400'
                  )}
                >
                  Replace
                </button>
              </div>
            }
          >
            {rightTab === 'groups' ? (
              result.matches.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-10 text-center text-xs text-slate-400">
                  <Sparkles className="mb-2 h-5 w-5 opacity-40" />
                  <p>No matches found for this pattern.</p>
                </div>
              ) : (
                <div className="max-h-[400px] divide-y divide-slate-100 overflow-y-auto dark:divide-zinc-800/80">
                  {result.matches.slice(0, 150).map((m, idx) => (
                    <div key={`${m.index}-${idx}`} className="space-y-1.5 p-3 font-mono text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Match #{idx + 1}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                          [{m.index}..{m.end}]
                        </span>
                      </div>
                      <p className="break-all font-semibold text-slate-900 dark:text-zinc-100">
                        {m.value || '(empty match)'}
                      </p>

                      {Object.keys(m.namedGroups).length > 0 && (
                        <div className="space-y-0.5 border-l-2 border-violet-500/40 pl-2 text-[11px]">
                          {Object.entries(m.namedGroups).map(([name, val]) => (
                            <div key={name} className="flex gap-2">
                              <span className="text-violet-600 dark:text-violet-400">{name}:</span>
                              <span className="break-all text-slate-700 dark:text-zinc-300">
                                {val || '∅'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {m.groups.length > 0 && Object.keys(m.namedGroups).length === 0 && (
                        <div className="space-y-0.5 border-l-2 border-sky-500/40 pl-2 text-[11px]">
                          {m.groups.map((g, gIdx) => (
                            <div key={gIdx} className="flex gap-2">
                              <span className="text-sky-600 dark:text-sky-400">${gIdx + 1}:</span>
                              <span className="break-all text-slate-700 dark:text-zinc-300">
                                {g || '∅'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="flex h-full flex-col gap-3 p-3.5 text-xs">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replacement}
                    onChange={(e) => setReplacement(e.target.value)}
                    placeholder="Replacement pattern (e.g. $1.$2 or $<major>.0.0)..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <CopyButton value={result.replacedText} label="Copy" />
                </div>
                <pre className="flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                  {result.replacedText}
                </pre>
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
