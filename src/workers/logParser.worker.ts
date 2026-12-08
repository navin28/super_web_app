export type LogSeverity = 'FATAL' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'UNKNOWN';

export interface ParsedLogEntry {
  index: number;
  timestamp: string;
  timestampMs: number;
  severity: LogSeverity;
  service: string;
  message: string;
  stackTrace?: string;
  flatFields: Record<string, string>;
  rawJson: string;
  searchIndex: string;
}

export interface LogParseRequest {
  id: number;
  rawText: string;
}

export interface LogParseResponse {
  id: number;
  entries: ParsedLogEntry[];
  counts: Record<LogSeverity, number>;
  malformedLines: number;
  durationMs: number;
}

function normalizeSeverity(val: unknown): LogSeverity {
  if (typeof val === 'number') {
    if (val >= 60) return 'FATAL';
    if (val >= 50) return 'ERROR';
    if (val >= 40) return 'WARN';
    if (val >= 30) return 'INFO';
    return 'DEBUG';
  }
  const s = String(val ?? '').trim().toUpperCase();
  if (s === 'FATAL' || s === 'CRITICAL' || s === 'ALERT' || s === 'EMERGENCY') return 'FATAL';
  if (s === 'ERROR' || s === 'ERR') return 'ERROR';
  if (s === 'WARN' || s === 'WARNING') return 'WARN';
  if (s === 'INFO' || s === 'NOTICE') return 'INFO';
  if (s === 'DEBUG' || s === 'TRACE' || s === 'VERBOSE') return 'DEBUG';
  return 'UNKNOWN';
}

function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, string> = {}
): Record<string, string> {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v === null || v === undefined) {
      out[path] = 'null';
    } else if (Array.isArray(v)) {
      out[path] = JSON.stringify(v);
    } else if (typeof v === 'object') {
      flattenObject(v as Record<string, unknown>, path, out);
    } else {
      out[path] = String(v);
    }
  }
  return out;
}

function extractStackTrace(obj: Record<string, unknown>, flat: Record<string, string>, msg: string): string | undefined {
  const candidates = [
    flat['stack'],
    flat['stack_trace'],
    flat['stackTrace'],
    flat['err.stack'],
    flat['error.stack'],
    flat['exception.stacktrace'],
    typeof obj.traceback === 'string' ? obj.traceback : undefined,
  ];
  for (const c of candidates) {
    if (c && c.trim().length > 10) return c;
  }
  if (msg.includes('\n    at ') || msg.includes('Traceback (most recent call last)')) {
    return msg;
  }
  return undefined;
}

self.onmessage = (event: MessageEvent<LogParseRequest>) => {
  const { id, rawText } = event.data;
  const start = performance.now();

  const counts: Record<LogSeverity, number> = {
    FATAL: 0,
    ERROR: 0,
    WARN: 0,
    INFO: 0,
    DEBUG: 0,
    UNKNOWN: 0,
  };

  const entries: ParsedLogEntry[] = [];
  let malformedLines = 0;
  const lines = rawText.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Support prefixed Docker / CloudWatch lines like `2026-12-08T10:00:00Z {"level":"info",...}`
    const jsonStart = trimmed.indexOf('{');
    if (jsonStart < 0) {
      malformedLines++;
      continue;
    }

    const prefixTs = jsonStart > 0 ? trimmed.slice(0, jsonStart).trim() : '';
    const jsonCandidate = trimmed.slice(jsonStart);

    try {
      const parsed = JSON.parse(jsonCandidate) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        malformedLines++;
        continue;
      }

      const obj = parsed as Record<string, unknown>;
      const flatFields = flattenObject(obj);

      const rawTs =
        flatFields['timestamp'] ??
        flatFields['@timestamp'] ??
        flatFields['time'] ??
        flatFields['ts'] ??
        flatFields['receiveTimestamp'] ??
        prefixTs;

      let timestampMs = 0;
      if (rawTs) {
        const numeric = Number(rawTs);
        if (!Number.isNaN(numeric) && numeric > 1_000_000_000) {
          timestampMs = numeric > 1e12 ? numeric : numeric * 1000;
        } else {
          const parsedDate = Date.parse(rawTs);
          if (!Number.isNaN(parsedDate)) timestampMs = parsedDate;
        }
      }

      const severity = normalizeSeverity(
        obj.severity ?? obj.level ?? flatFields['log.level'] ?? flatFields['status']
      );

      const service =
        flatFields['service'] ??
        flatFields['serviceContext.service'] ??
        flatFields['resource.labels.container_name'] ??
        flatFields['logger'] ??
        flatFields['name'] ??
        flatFields['source'] ??
        'app';

      const message =
        flatFields['message'] ??
        flatFields['msg'] ??
        flatFields['textPayload'] ??
        flatFields['jsonPayload.message'] ??
        flatFields['log'] ??
        flatFields['error.message'] ??
        jsonCandidate.slice(0, 140);

      const stackTrace = extractStackTrace(obj, flatFields, message);
      counts[severity]++;

      const formattedTs = timestampMs
        ? new Date(timestampMs).toISOString().replace('T', ' ').replace('Z', '')
        : rawTs || `#${entries.length + 1}`;

      entries.push({
        index: entries.length,
        timestamp: formattedTs,
        timestampMs,
        severity,
        service,
        message: message.split('\n')[0],
        stackTrace,
        flatFields,
        rawJson: jsonCandidate,
        searchIndex: `${severity} ${service} ${message} ${Object.entries(flatFields)
          .map(([k, v]) => `${k}=${v}`)
          .join(' ')}`.toLowerCase(),
      });
    } catch {
      malformedLines++;
    }
  }

  self.postMessage({
    id,
    entries,
    counts,
    malformedLines,
    durationMs: Number((performance.now() - start).toFixed(1)),
  } satisfies LogParseResponse);
};
