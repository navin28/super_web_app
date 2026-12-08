import { Tiktoken } from 'js-tiktoken/lite';
import { diffLines } from 'diff';

export interface AuditedToolMetric {
  name: string;
  originalTokens: number;
  compactTokens: number;
  savedTokens: number;
  descriptionChars: number;
  propertyCount: number;
  severity: 'ok' | 'warn' | 'bloat';
  flags: string[];
}

export interface SchemaAuditDiffLine {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

export interface SchemaAuditRequest {
  id: number;
  rawJson: string;
}

export interface SchemaAuditResponse {
  id: number;
  ok: boolean;
  error?: string;
  tools: AuditedToolMetric[];
  totalOriginalTokens: number;
  totalCompactTokens: number;
  savedTokens: number;
  savedPercent: number;
  compactedJson: string;
  diffLines: SchemaAuditDiffLine[];
  durationMs: number;
}

let cachedEncoder: Tiktoken | null = null;

async function getEncoder(): Promise<Tiktoken> {
  if (cachedEncoder) return cachedEncoder;
  const mod = await import('js-tiktoken/ranks/o200k_base');
  cachedEncoder = new Tiktoken(mod.default);
  return cachedEncoder;
}

function tightenDescription(text: string, maxChars = 140): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    .replace(
      /\b(This tool allows you to|Use this tool to|This function is used to|Please note that|In order to|You can use this to)\b/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  // Keep first concise sentence if it fits
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0];
  if (firstSentence && firstSentence.length >= 24 && firstSentence.length <= maxChars) {
    return firstSentence;
  }
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

function compactSchemaNode(node: unknown, propName?: string): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((item) => compactSchemaNode(item));

  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(src)) {
    // Drop verbose non-structural documentation bloat
    if (k === 'examples' || k === '$schema' || k === 'title') continue;
    if (k === 'additionalProperties' && v === true) continue;

    if (k === 'description' && typeof v === 'string') {
      const tightened = tightenDescription(v, 95);
      // Skip redundant property descriptions that merely restate the property name
      const normalizedProp = (propName ?? '').toLowerCase().replace(/[_-]/g, ' ').trim();
      const normalizedDesc = tightened
        .toLowerCase()
        .replace(/^(the|a|an)\s+/, '')
        .replace(/[.!?]+$/, '')
        .trim();
      if (normalizedProp && normalizedDesc === normalizedProp) {
        continue;
      }
      if (tightened) out[k] = tightened;
      continue;
    }

    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const nextProps: Record<string, unknown> = {};
      for (const [pKey, pVal] of Object.entries(v as Record<string, unknown>)) {
        nextProps[pKey] = compactSchemaNode(pVal, pKey);
      }
      out[k] = nextProps;
      continue;
    }

    out[k] = compactSchemaNode(v);
  }

  return out;
}

function compactTool(tool: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: tool.name,
  };
  if (typeof tool.description === 'string' && tool.description.trim()) {
    out.description = tightenDescription(tool.description, 150);
  }
  if (tool.inputSchema && typeof tool.inputSchema === 'object') {
    out.inputSchema = compactSchemaNode(tool.inputSchema);
  } else if (tool.input_schema && typeof tool.input_schema === 'object') {
    out.input_schema = compactSchemaNode(tool.input_schema);
  }
  if (tool.annotations) {
    out.annotations = tool.annotations;
  }
  return out;
}

function countProperties(schema: unknown): number {
  if (!schema || typeof schema !== 'object') return 0;
  const obj = schema as Record<string, unknown>;
  let count = 0;
  if (obj.properties && typeof obj.properties === 'object' && !Array.isArray(obj.properties)) {
    const entries = Object.entries(obj.properties as Record<string, unknown>);
    count += entries.length;
    for (const [, val] of entries) {
      count += countProperties(val);
    }
  }
  if (obj.items) {
    count += countProperties(obj.items);
  }
  return count;
}

self.onmessage = async (event: MessageEvent<SchemaAuditRequest>) => {
  const { id, rawJson } = event.data;
  const start = performance.now();

  try {
    const parsed = JSON.parse(rawJson) as unknown;
    let rawTools: unknown[] = [];

    if (Array.isArray(parsed)) {
      rawTools = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.tools)) {
        rawTools = obj.tools;
      } else if (
        obj.result &&
        typeof obj.result === 'object' &&
        Array.isArray((obj.result as Record<string, unknown>).tools)
      ) {
        rawTools = (obj.result as Record<string, unknown>).tools as unknown[];
      }
    }

    const toolObjects = rawTools.filter(
      (t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && 'name' in t)
    );

    if (toolObjects.length === 0) {
      self.postMessage({
        id,
        ok: false,
        error: 'No MCP tools found. Expected an array of tools, {"tools": [...]}, or JSON-RPC {"result": {"tools": [...]}}.',
        tools: [],
        totalOriginalTokens: 0,
        totalCompactTokens: 0,
        savedTokens: 0,
        savedPercent: 0,
        compactedJson: '',
        diffLines: [],
        durationMs: Number((performance.now() - start).toFixed(1)),
      } satisfies SchemaAuditResponse);
      return;
    }

    const encoder = await getEncoder();
    const metrics: AuditedToolMetric[] = [];
    const compactedTools: Record<string, unknown>[] = [];

    for (const tool of toolObjects) {
      const name = String(tool.name);
      const desc = typeof tool.description === 'string' ? tool.description : '';
      const schema = tool.inputSchema ?? tool.input_schema;
      const propertyCount = countProperties(schema);

      const originalSerialized = JSON.stringify(tool);
      const compacted = compactTool(tool);
      const compactSerialized = JSON.stringify(compacted);
      compactedTools.push(compacted);

      const originalTokens = encoder.encode(originalSerialized).length;
      const compactTokens = encoder.encode(compactSerialized).length;
      const savedTokens = Math.max(0, originalTokens - compactTokens);

      const flags: string[] = [];
      if (originalTokens >= 350) {
        flags.push(`High cost (${originalTokens} tok/turn)`);
      } else if (originalTokens >= 180) {
        flags.push(`Elevated (${originalTokens} tok/turn)`);
      }
      if (desc.length > 220) {
        flags.push(`Verbose description (${desc.length} chars)`);
      }
      if (!desc.trim()) {
        flags.push('Missing description');
      }
      if (propertyCount > 10) {
        flags.push(`Wide schema (${propertyCount} fields)`);
      }
      if (savedTokens >= 35) {
        flags.push(`-${savedTokens} tok compactable`);
      }

      const severity: AuditedToolMetric['severity'] =
        originalTokens >= 350 || desc.length > 350
          ? 'bloat'
          : flags.length > 0
            ? 'warn'
            : 'ok';

      metrics.push({
        name,
        originalTokens,
        compactTokens,
        savedTokens,
        descriptionChars: desc.length,
        propertyCount,
        severity,
        flags,
      });
    }

    metrics.sort((a, b) => b.originalTokens - a.originalTokens);

    const normalizedOrigJson = JSON.stringify({ tools: toolObjects }, null, 2);
    const compactedJson = JSON.stringify({ tools: compactedTools }, null, 2);

    const totalOriginalTokens = metrics.reduce((s, m) => s + m.originalTokens, 0);
    const totalCompactTokens = metrics.reduce((s, m) => s + m.compactTokens, 0);
    const savedTokens = Math.max(0, totalOriginalTokens - totalCompactTokens);
    const savedPercent =
      totalOriginalTokens > 0 ? Number(((savedTokens / totalOriginalTokens) * 100).toFixed(1)) : 0;

    const rawDiff = diffLines(normalizedOrigJson, compactedJson);
    const diffOutput: SchemaAuditDiffLine[] = [];
    for (const part of rawDiff) {
      const lines = part.value.split('\n');
      if (lines[lines.length - 1] === '') lines.pop();
      for (const line of lines) {
        diffOutput.push({
          type: part.added ? 'added' : part.removed ? 'removed' : 'equal',
          text: line,
        });
      }
    }

    self.postMessage({
      id,
      ok: true,
      tools: metrics,
      totalOriginalTokens,
      totalCompactTokens,
      savedTokens,
      savedPercent,
      compactedJson,
      diffLines: diffOutput,
      durationMs: Number((performance.now() - start).toFixed(1)),
    } satisfies SchemaAuditResponse);
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON payload.',
      tools: [],
      totalOriginalTokens: 0,
      totalCompactTokens: 0,
      savedTokens: 0,
      savedPercent: 0,
      compactedJson: '',
      diffLines: [],
      durationMs: Number((performance.now() - start).toFixed(1)),
    } satisfies SchemaAuditResponse);
  }
};
