export interface RegexMatchItem {
  index: number;
  end: number;
  value: string;
  groups: string[];
  namedGroups: Record<string, string>;
}

export interface RegexWorkerRequest {
  id: number;
  pattern: string;
  flags: string;
  text: string;
  replacement: string;
}

export interface RegexWorkerResponse {
  id: number;
  ok: boolean;
  error?: string;
  matches: RegexMatchItem[];
  truncated: boolean;
  replacedText: string;
  durationMs: number;
}

const MAX_MATCHES = 2000;

self.onmessage = (event: MessageEvent<RegexWorkerRequest>) => {
  const { id, pattern, flags, text, replacement } = event.data;
  const start = performance.now();

  if (!pattern) {
    self.postMessage({
      id,
      ok: true,
      matches: [],
      truncated: false,
      replacedText: text,
      durationMs: 0,
    } satisfies RegexWorkerResponse);
    return;
  }

  try {
    const regex = new RegExp(pattern, flags);
    const matches: RegexMatchItem[] = [];
    let truncated = false;

    if (flags.includes('g')) {
      let m: RegExpExecArray | null;
      while ((m = regex.exec(text)) !== null) {
        if (matches.length >= MAX_MATCHES) {
          truncated = true;
          break;
        }
        matches.push({
          index: m.index,
          end: m.index + m[0].length,
          value: m[0],
          groups: m.slice(1).map((g) => (g === undefined ? '' : g)),
          namedGroups: m.groups
            ? Object.fromEntries(
                Object.entries(m.groups).map(([k, v]) => [k, v === undefined ? '' : v])
              )
            : {},
        });
        // Prevent infinite loop on zero-width matches
        if (m[0].length === 0) {
          regex.lastIndex++;
        }
      }
    } else {
      const m = regex.exec(text);
      if (m) {
        matches.push({
          index: m.index,
          end: m.index + m[0].length,
          value: m[0],
          groups: m.slice(1).map((g) => (g === undefined ? '' : g)),
          namedGroups: m.groups
            ? Object.fromEntries(
                Object.entries(m.groups).map(([k, v]) => [k, v === undefined ? '' : v])
              )
            : {},
        });
      }
    }

    const replaceRegex = new RegExp(pattern, flags);
    const replacedText = replacement !== '' ? text.replace(replaceRegex, replacement) : text;

    self.postMessage({
      id,
      ok: true,
      matches,
      truncated,
      replacedText,
      durationMs: Number((performance.now() - start).toFixed(2)),
    } satisfies RegexWorkerResponse);
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
      matches: [],
      truncated: false,
      replacedText: text,
      durationMs: Number((performance.now() - start).toFixed(2)),
    } satisfies RegexWorkerResponse);
  }
};
