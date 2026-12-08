import { useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, Clock, Globe } from 'lucide-react';
import { CopyButton, PaneCard } from '@/components/ui';

const TIMEZONES = [
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { id: 'Asia/Kolkata', label: 'IST — Asia/Kolkata (UTC+05:30)' },
  { id: 'America/New_York', label: 'EST/EDT — America/New_York' },
  { id: 'America/Chicago', label: 'CST/CDT — America/Chicago' },
  { id: 'America/Los_Angeles', label: 'PST/PDT — America/Los_Angeles' },
  { id: 'Europe/London', label: 'GMT/BST — Europe/London' },
  { id: 'Europe/Berlin', label: 'CET/CEST — Europe/Berlin' },
  { id: 'Asia/Singapore', label: 'SGT — Asia/Singapore' },
  { id: 'Asia/Tokyo', label: 'JST — Asia/Tokyo' },
  { id: 'Australia/Sydney', label: 'AEST/AEDT — Australia/Sydney' },
];

const CRON_PRESETS = [
  { label: 'Every 15m (Workdays)', expr: '*/15 9-17 * * 1-5' },
  { label: 'Every 5 minutes', expr: '*/5 * * * *' },
  { label: 'Daily 02:30', expr: '30 2 * * *' },
  { label: 'Mon 09:00', expr: '0 9 * * MON' },
  { label: '1st of Month', expr: '0 0 1 * *' },
  { label: 'Weekends Noon', expr: '0 12 * * 0,6' },
];

const MONTH_NAMES: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const DOW_NAMES: Record<string, number> = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

const DOW_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_LABELS = [
  '', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const ALIAS_MAP: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

interface ParsedCron {
  fields: [string, string, string, string, string];
  minutes: Set<number>;
  hours: Set<number>;
  doms: Set<number>;
  months: Set<number>;
  dows: Set<number>;
  domWildcard: boolean;
  dowWildcard: boolean;
}

function parseField(
  token: string,
  min: number,
  max: number,
  nameMap?: Record<string, number>,
  isDow = false
): Set<number> {
  const result = new Set<number>();
  const upper = token.toUpperCase();

  const parseValue = (raw: string): number => {
    if (nameMap && raw in nameMap) return nameMap[raw];
    if (!/^\d+$/.test(raw)) throw new Error(`Invalid cron value "${raw}"`);
    const n = Number(raw);
    if (isDow && n === 7) return 0;
    if (n < min || n > max) throw new Error(`Value ${n} out of range [${min}..${max}]`);
    return n;
  };

  for (const part of upper.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`Invalid step "/${stepPart}" in "${token}"`);
    }

    let start = min;
    let end = max;
    if (rangePart === '*') {
      start = min;
      end = max;
    } else if (rangePart.includes('-')) {
      const [sStr, eStr] = rangePart.split('-');
      start = parseValue(sStr);
      end = parseValue(eStr);
      if (start > end) throw new Error(`Invalid range "${rangePart}" in "${token}"`);
    } else {
      start = parseValue(rangePart);
      end = stepPart !== undefined ? max : start;
    }

    for (let v = start; v <= end; v += step) {
      result.add(isDow && v === 7 ? 0 : v);
    }
  }

  if (result.size === 0) throw new Error(`Empty value set for "${token}"`);
  return result;
}

function parseCron(rawExpr: string): ParsedCron {
  const trimmed = rawExpr.trim();
  const expanded = ALIAS_MAP[trimmed.toLowerCase()] ?? trimmed;
  const parts = expanded.split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(
      `Expected 5 space-separated fields (min hour dom month dow), got ${parts.length}.`
    );
  }
  const [minF, hourF, domF, monF, dowF] = parts;
  return {
    fields: [minF, hourF, domF, monF, dowF],
    minutes: parseField(minF, 0, 59),
    hours: parseField(hourF, 0, 23),
    doms: parseField(domF, 1, 31),
    months: parseField(monF, 1, 12, MONTH_NAMES),
    dows: parseField(dowF, 0, 7, DOW_NAMES, true),
    domWildcard: domF === '*',
    dowWildcard: dowF === '*',
  };
}

function describeCron(cron: ParsedCron): string {
  const [minF, hourF, domF, monF, dowF] = cron.fields;
  const segments: string[] = [];

  // Time description
  if (minF === '*' && hourF === '*') {
    segments.push('Every minute');
  } else if (minF.startsWith('*/') && hourF === '*') {
    segments.push(`Every ${minF.slice(2)} minutes`);
  } else if (minF.startsWith('*/')) {
    segments.push(`Every ${minF.slice(2)} minutes during hour(s) ${hourF}`);
  } else if (/^\d+$/.test(minF) && /^\d+$/.test(hourF)) {
    segments.push(`At ${hourF.padStart(2, '0')}:${minF.padStart(2, '0')}`);
  } else if (/^\d+$/.test(minF) && hourF === '*') {
    segments.push(`At minute :${minF.padStart(2, '0')} of every hour`);
  } else if (/^\d+$/.test(minF) && hourF.startsWith('*/')) {
    segments.push(`At minute :${minF.padStart(2, '0')} past every ${hourF.slice(2)} hours`);
  } else {
    segments.push(`At minute(s) ${minF} of hour(s) ${hourF}`);
  }

  // Day of month
  if (domF !== '*') {
    segments.push(`on day ${domF} of the month`);
  }

  // Month
  if (monF !== '*') {
    const monList = Array.from(cron.months)
      .sort((a, b) => a - b)
      .map((m) => MONTH_LABELS[m])
      .join(', ');
    segments.push(`in ${monList}`);
  }

  // Day of week
  if (dowF !== '*') {
    if (dowF === '1-5' || dowF.toUpperCase() === 'MON-FRI') {
      segments.push('Monday through Friday');
    } else if (dowF === '0,6' || dowF === '6,0' || dowF === '6,7') {
      segments.push('on weekends');
    } else {
      const dowList = Array.from(cron.dows)
        .sort((a, b) => a - b)
        .map((d) => DOW_LABELS[d])
        .join(', ');
      segments.push(`on ${dowList}`);
    }
  }

  return segments.join(', ');
}

function getTzParts(date: Date, formatter: Intl.DateTimeFormat) {
  const parts = formatter.formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let weekday = 0;

  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value);
    else if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
    else if (p.type === 'weekday') {
      weekday = DOW_NAMES[p.value.slice(0, 3).toUpperCase()] ?? 0;
    }
  }
  return { year, month, day, hour, minute, weekday };
}

function matchesCron(cron: ParsedCron, p: ReturnType<typeof getTzParts>): boolean {
  if (!cron.months.has(p.month)) return false;
  if (!cron.hours.has(p.hour)) return false;
  if (!cron.minutes.has(p.minute)) return false;

  const domOk = cron.doms.has(p.day);
  const dowOk = cron.dows.has(p.weekday);

  if (cron.domWildcard && cron.dowWildcard) return true;
  if (cron.domWildcard) return dowOk;
  if (cron.dowWildcard) return domOk;
  // Standard Vixie cron semantics: when both DOM and DOW are restricted, either match triggers
  return domOk || dowOk;
}

function computeNextRuns(cron: ParsedCron, timeZone: string, count = 20): Date[] {
  const partsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const runs: Date[] = [];
  // Start at next whole minute
  let cursorMs = Math.ceil((Date.now() + 1000) / 60_000) * 60_000;
  const maxIterations = 525_960 * 2; // up to 2 years of minutes, with fast-forward skipping

  let iter = 0;
  while (runs.length < count && iter < maxIterations) {
    iter++;
    const d = new Date(cursorMs);
    const p = getTzParts(d, partsFormatter);

    if (!cron.months.has(p.month)) {
      // Jump ahead by ~24 hours when month doesn't match
      cursorMs += 24 * 60 * 60_000;
      continue;
    }

    const domOk = cron.doms.has(p.day);
    const dowOk = cron.dows.has(p.weekday);
    const dayMatches =
      (cron.domWildcard && cron.dowWildcard) ||
      (cron.domWildcard && dowOk) ||
      (cron.dowWildcard && domOk) ||
      (!cron.domWildcard && !cron.dowWildcard && (domOk || dowOk));

    if (!dayMatches) {
      // Skip ahead to start of next hour/day safely
      const minsLeftInDay = (23 - p.hour) * 60 + (60 - p.minute);
      cursorMs += Math.max(1, minsLeftInDay) * 60_000;
      continue;
    }

    if (!cron.hours.has(p.hour)) {
      const minsLeftInHour = 60 - p.minute;
      cursorMs += Math.max(1, minsLeftInHour) * 60_000;
      continue;
    }

    if (matchesCron(cron, p)) {
      runs.push(d);
    }
    cursorMs += 60_000;
  }

  return runs;
}

function formatDelta(ms: number): string {
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) return `in ${hrs}h ${remM}m`;
  const days = Math.floor(hrs / 24);
  return `in ${days}d ${hrs % 24}h`;
}

export default function CronSimulator() {
  const [expression, setExpression] = useState('*/15 9-17 * * 1-5');
  const [timeZone, setTimeZone] = useState('UTC');

  const simulation = useMemo(() => {
    try {
      const parsed = parseCron(expression);
      const description = describeCron(parsed);
      const runs = computeNextRuns(parsed, timeZone, 20);
      return { ok: true as const, parsed, description, runs, error: '' };
    } catch (err) {
      return {
        ok: false as const,
        parsed: null,
        description: '',
        runs: [] as Date[],
        error: err instanceof Error ? err.message : 'Invalid cron expression.',
      };
    }
  }, [expression, timeZone]);

  const tzFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        timeZoneName: 'short',
      }),
    [timeZone]
  );

  const runsClipboardText = useMemo(
    () => simulation.runs.map((d, i) => `${i + 1}. ${tzFormatter.format(d)} (${d.toISOString()})`).join('\n'),
    [simulation.runs, tzFormatter]
  );

  const nowMs = Date.now();
  const fieldLabels = ['Minute (0-59)', 'Hour (0-23)', 'Day of Month (1-31)', 'Month (1-12)', 'Day of Week (0-6)'];

  return (
    <div className="space-y-4">
      {/* Input + Timezone + Presets */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-zinc-700 dark:bg-zinc-950">
            <CalendarClock className="h-4 w-4 shrink-0 text-emerald-500" />
            <input
              type="text"
              value={expression}
              onChange={(e) => setExpression(e.target.value)}
              spellCheck={false}
              placeholder="* * * * * or @daily"
              className="w-full bg-transparent font-mono text-base font-semibold tracking-wider text-slate-900 focus:outline-none dark:text-zinc-100"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Globe className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Timezone"
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Plain English Summary */}
        {simulation.ok ? (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
            &ldquo;{simulation.description}&rdquo;{' '}
            <span className="font-mono text-xs opacity-75">({timeZone})</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{simulation.error}</span>
          </div>
        )}

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 dark:text-zinc-500">Presets:</span>
          {CRON_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setExpression(p.expr)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600 transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 5-Field Breakdown */}
      {simulation.ok && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {simulation.parsed.fields.map((val, idx) => (
            <div
              key={fieldLabels[idx]}
              className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-900/70"
            >
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {val}
              </p>
              <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                {fieldLabels[idx]}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Next 20 Execution Timestamps */}
      <PaneCard
        title="Next 20 Scheduled Executions"
        subtitle={timeZone}
        className="min-h-[380px]"
        actions={
          <CopyButton
            value={runsClipboardText}
            disabled={simulation.runs.length === 0}
            label="Copy 20 Runs"
          />
        }
      >
        {simulation.runs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No upcoming executions found within the next 2 years.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                <tr>
                  <th className="w-12 px-4 py-2 font-medium">#</th>
                  <th className="px-4 py-2 font-medium">Scheduled Time ({timeZone})</th>
                  <th className="px-4 py-2 font-medium">UTC (ISO-8601)</th>
                  <th className="px-4 py-2 text-right font-medium">Relative</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-zinc-800/80">
                {simulation.runs.map((d, i) => (
                  <tr key={d.toISOString()} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                    <td className="px-4 py-2 font-medium text-slate-900 dark:text-zinc-100">
                      {tzFormatter.format(d)}
                    </td>
                    <td className="px-4 py-2 text-slate-500 dark:text-zinc-400">
                      {d.toISOString()}
                    </td>
                    <td className="px-4 py-2 text-right text-emerald-600 dark:text-emerald-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDelta(d.getTime() - nowMs)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PaneCard>
    </div>
  );
}
