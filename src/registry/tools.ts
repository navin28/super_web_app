import {
  Activity,
  ArrowLeftRight,
  Blocks,
  Braces,
  Cpu,
  Database,
  FileCode2,
  FileDiff,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Gauge,
  GitBranch,
  Network,
  Palette,
  PenTool,
  Plug,
  Route,
  ScanSearch,
  ScrollText,
  Settings2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { fuzzyMatch } from '@/lib/fuzzy';
import type { CategoryMeta, ToolCategory, ToolMetadata } from './types';

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'vibe-coding',
    label: 'Vibe Coding & LLM',
    shortLabel: 'Vibe Coding',
    description: 'Context flatteners, secret scrubbers, tokenizers, schemas, and diffs.',
    phase: 'Phase 1',
    icon: Sparkles,
    accentClass: 'text-violet-500 dark:text-violet-400',
  },
  {
    id: 'mcp-agents',
    label: 'MCP & Agents',
    shortLabel: 'MCP & Agents',
    description: 'MCP config builders, namespace routers, schema auditors, and traces.',
    phase: 'Phase 2',
    icon: Network,
    accentClass: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'data-docs',
    label: 'Data & Documents',
    shortLabel: 'Data & Docs',
    description: 'Local PDF/DOCX converters, DuckDB SQL explorer, configs, and logs.',
    phase: 'Phase 3',
    icon: FileSpreadsheet,
    accentClass: 'text-emerald-500 dark:text-emerald-400',
  },
  {
    id: 'dev-utils',
    label: 'Developer Utilities',
    shortLabel: 'Dev Utils',
    description: 'JWT verifier, cURL converter, Regex lab, Cron simulator, crypto & CIDR.',
    phase: 'Phase 4',
    icon: Wrench,
    accentClass: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'frontend-media',
    label: 'Frontend & Media',
    shortLabel: 'Frontend',
    description: 'UI previewer, SVG optimizer, local image compressor, and color palettes.',
    phase: 'Phase 5',
    icon: Palette,
    accentClass: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'foundation',
    label: 'Foundation & Sandbox',
    shortLabel: 'Foundation',
    description: 'Core Phase 0 UI primitives, local runtime diagnostics, and playground.',
    phase: 'Phase 0',
    icon: Cpu,
    accentClass: 'text-teal-500 dark:text-teal-400',
  },
];

export const CATEGORY_MAP: Record<ToolCategory, CategoryMeta> = CATEGORIES.reduce(
  (acc, cat) => {
    acc[cat.id] = cat;
    return acc;
  },
  {} as Record<ToolCategory, CategoryMeta>
);

/**
 * Central Tool Registry.
 * Every tool is lazily loaded via dynamic import() so heavy libraries/WASM bundles
 * are downloaded only when a user opens that tool.
 */
export const TOOLS: ToolMetadata[] = [
  // Phase 1: Vibe Coding & LLM Workflow Tools
  {
    id: 'folder-to-prompt',
    name: 'Folder-to-Prompt Flattener',
    description:
      'Drop a local directory to auto-ignore binaries/lockfiles and export an XML or Markdown LLM prompt with file tree & token estimates.',
    category: 'vibe-coding',
    keywords: [
      'folder',
      'directory',
      'flatten',
      'prompt',
      'repomix',
      'xml',
      'markdown',
      'gitignore',
      'tree',
      'context',
      'codebase',
    ],
    icon: FolderTree,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/FolderFlattener'),
  },
  {
    id: 'secret-scrubber',
    name: 'Pre-Prompt Secret & PII Scrubber',
    description:
      'Detect and redact API keys, AWS/GCP creds, JWTs, DB URIs, emails & IPs via regex + Shannon entropy with 1-click RAM-only Re-hydrate.',
    category: 'vibe-coding',
    keywords: [
      'secret',
      'pii',
      'scrub',
      'redact',
      'rehydrate',
      'env',
      'api key',
      'aws',
      'jwt',
      'entropy',
      'mask',
      'privacy',
    ],
    icon: ShieldAlert,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/SecretScrubber'),
  },
  {
    id: 'token-counter',
    name: 'Token Counter & Context Visualizer',
    description:
      'Live Web Worker BPE token counting and cost estimation across Claude, Gemini, and OpenAI with a System/Tools/User stacked bar.',
    category: 'vibe-coding',
    keywords: [
      'token',
      'tiktoken',
      'cost',
      'context',
      'window',
      'claude',
      'gemini',
      'openai',
      'gpt',
      'pricing',
      'bpe',
    ],
    icon: Gauge,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/TokenCounter'),
  },
  {
    id: 'schema-studio',
    name: 'Structured Output Schema Studio',
    description:
      'Paste sample JSON to instantly generate strict JSON Schema, TypeScript interfaces, Zod schemas, and Pydantic v2 models.',
    category: 'vibe-coding',
    keywords: [
      'json',
      'schema',
      'structured output',
      'typescript',
      'zod',
      'pydantic',
      'interface',
      'types',
      'codegen',
    ],
    icon: Braces,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/SchemaStudio'),
  },
  {
    id: 'code-diff-checker',
    name: 'AI Output & Code Diff Checker',
    description:
      'Side-by-side and unified line/word-level diff viewer running in a Web Worker for comparing LLM refactors, plus Git .patch export.',
    category: 'vibe-coding',
    keywords: [
      'diff',
      'compare',
      'patch',
      'side by side',
      'unified',
      'word diff',
      'refactor',
      'code review',
      'merge',
    ],
    icon: FileDiff,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/CodeDiffChecker'),
  },
  {
    id: 'instruction-builder',
    name: 'Instruction File Builder',
    description:
      'Visual builder, stack presets, and live linter for CLAUDE.md, AGENTS.md, .cursorrules, and SKILL.md agent instruction files.',
    category: 'vibe-coding',
    keywords: [
      'claude.md',
      'agents.md',
      'cursorrules',
      'skill.md',
      'instructions',
      'prompt',
      'linter',
      'rules',
      'preset',
    ],
    icon: FileText,
    badge: 'Phase 1',
    component: () => import('@/tools/vibe-coding/InstructionBuilder'),
  },

  // Phase 2: MCP & Agent Routing Tools
  {
    id: 'mcp-config-generator',
    name: 'Universal MCP Config Generator & Merger',
    description:
      'Visual builder, validator, and JSON merger for mcp.json across Claude Desktop, Cursor, Windsurf, CLI agents, and VS Code (stdio, HTTP & SSE).',
    category: 'mcp-agents',
    keywords: [
      'mcp',
      'mcp.json',
      'claude desktop',
      'cursor',
      'windsurf',
      'stdio',
      'sse',
      'streamable http',
      'merge',
      'config',
      'npx',
      'uvx',
    ],
    icon: Settings2,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/McpConfigGenerator'),
  },
  {
    id: 'mcp-router-planner',
    name: 'MCP Router & Namespace Planner',
    description:
      'Import multiple MCP server tool lists to detect name collisions, assign namespace prefixes, tag read-only/destructive tools, and export LiteLLM/FastMCP routes.',
    category: 'mcp-agents',
    keywords: [
      'mcp',
      'router',
      'namespace',
      'prefix',
      'collision',
      'litellm',
      'fastmcp',
      'gateway',
      'destructive',
      'read-only',
    ],
    icon: Route,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/McpRouterPlanner'),
  },
  {
    id: 'schema-token-auditor',
    name: 'Tool Schema Token Auditor',
    description:
      'Audit MCP tools/list JSON payloads in a Web Worker for per-tool BPE token bloat, flag verbose descriptions, and inspect compact-rewrite diffs.',
    category: 'mcp-agents',
    keywords: [
      'mcp',
      'tools/list',
      'token',
      'audit',
      'bloat',
      'schema',
      'compact',
      'rewrite',
      'diff',
      'cost',
    ],
    icon: ScanSearch,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/SchemaTokenAuditor'),
  },
  {
    id: 'mcp-trace-inspector',
    name: 'JSON-RPC 2.0 / MCP Trace Inspector',
    description:
      'Parse raw stdio NDJSON or SSE logs into an interactive timeline of initialize, tools/list, and tools/call steps with latency, byte sizes, and errors.',
    category: 'mcp-agents',
    keywords: [
      'json-rpc',
      'jsonrpc',
      'mcp',
      'trace',
      'logs',
      'stdio',
      'sse',
      'timeline',
      'latency',
      'debug',
      'tools/call',
    ],
    icon: Activity,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/McpTraceInspector'),
  },
  {
    id: 'localhost-mcp-tester',
    name: 'Direct Localhost MCP Tester',
    description:
      'Connect directly from the browser via fetch to localhost or CORS-enabled HTTP MCP servers to initialize, list tools, and execute test calls.',
    category: 'mcp-agents',
    keywords: [
      'localhost',
      'mcp',
      'tester',
      'fetch',
      'cors',
      'proxy',
      'supergateway',
      'tools/call',
      'http',
      'client',
    ],
    icon: Plug,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/LocalhostMcpTester'),
  },
  {
    id: 'agent-workflow-visualizer',
    name: 'Agent Handoff & Workflow Visualizer',
    description:
      'Paste a YAML or JSON multi-agent routing spec to render an interactive React Flow node-and-edge graph with Mermaid flowchart export.',
    category: 'mcp-agents',
    keywords: [
      'agent',
      'handoff',
      'workflow',
      'visualizer',
      'graph',
      'react flow',
      'mermaid',
      'multi-agent',
      'swarm',
      'routing',
      'yaml',
    ],
    icon: GitBranch,
    badge: 'Phase 2',
    component: () => import('@/tools/mcp-agents/AgentWorkflowVisualizer'),
  },

  // Phase 3: Document, File & Data Converters
  {
    id: 'doc-to-markdown',
    name: 'PDF / DOCX / HTML to Markdown',
    description:
      'Convert local PDF, Word (.docx), and HTML documents into clean, LLM-ready GFM Markdown with preserved headings and tables.',
    category: 'data-docs',
    keywords: [
      'pdf',
      'docx',
      'word',
      'html',
      'markdown',
      'convert',
      'pdfjs',
      'mammoth',
      'turndown',
      'document',
    ],
    icon: FileCode2,
    badge: 'Phase 3',
    component: () => import('@/tools/data-docs/DocToMarkdown'),
  },
  {
    id: 'data-sql-explorer',
    name: 'CSV / Parquet / JSONL SQL Explorer',
    description:
      'Powered by local DuckDB-WASM and a virtualized grid. Drop 100MB+ files, run full SQL (SELECT, GROUP BY, JOIN), and export CSV/JSON.',
    category: 'data-docs',
    keywords: [
      'csv',
      'tsv',
      'parquet',
      'jsonl',
      'ndjson',
      'sql',
      'duckdb',
      'wasm',
      'table',
      'join',
      'data',
      'explorer',
    ],
    icon: Database,
    badge: 'Phase 3',
    component: () => import('@/tools/data-docs/DataSqlExplorer'),
  },
  {
    id: 'config-converter',
    name: 'Universal Config Converter & Query',
    description:
      'Bidirectional conversion between JSON, YAML, TOML, XML, and .env with live validation and JSONPath / JQ-style path filtering.',
    category: 'data-docs',
    keywords: [
      'json',
      'yaml',
      'toml',
      'xml',
      'env',
      'dotenv',
      'convert',
      'jsonpath',
      'jq',
      'config',
      'query',
    ],
    icon: ArrowLeftRight,
    badge: 'Phase 3',
    component: () => import('@/tools/data-docs/ConfigConverter'),
  },
  {
    id: 'markdown-diagram-studio',
    name: 'Markdown + Diagram Studio',
    description:
      'Split-pane GitHub-Flavored Markdown editor with live Mermaid diagram rendering, KaTeX math typesetting, and SVG/PNG/PDF export.',
    category: 'data-docs',
    keywords: [
      'markdown',
      'mermaid',
      'katex',
      'math',
      'latex',
      'diagram',
      'preview',
      'svg',
      'png',
      'pdf',
      'gfm',
    ],
    icon: PenTool,
    badge: 'Phase 3',
    component: () => import('@/tools/data-docs/MarkdownStudio'),
  },
  {
    id: 'structured-log-viewer',
    name: 'Structured Log / NDJSON Viewer',
    description:
      'Parse CloudWatch, GCP, Docker, or Pino JSON logs in a Web Worker to flatten nested fields, filter by severity, and highlight stack traces.',
    category: 'data-docs',
    keywords: [
      'log',
      'logs',
      'ndjson',
      'jsonl',
      'cloudwatch',
      'gcp',
      'docker',
      'pino',
      'stack trace',
      'severity',
      'viewer',
    ],
    icon: ScrollText,
    badge: 'Phase 3',
    component: () => import('@/tools/data-docs/LogViewer'),
  },

  // Phase 0: Foundation & UI Sandbox
  {
    id: 'primitives-lab',
    name: 'UI Primitives & Local Lab',
    description:
      'Interactive sandbox for Phase 0 primitives: Dropzone, Split-Pane Editor, Copy with Toast, File Download, and Shannon Entropy.',
    category: 'foundation',
    keywords: [
      'sandbox',
      'primitives',
      'dropzone',
      'split pane',
      'editor',
      'copy',
      'toast',
      'download',
      'entropy',
      'demo',
      'phase 0',
    ],
    icon: Blocks,
    badge: 'Phase 0',
    component: () => import('@/tools/foundation/PrimitivesLab'),
  },
];

export function getToolById(id: string): ToolMetadata | undefined {
  return TOOLS.find((tool) => tool.id === id);
}

export function getToolsByCategory(category: ToolCategory): ToolMetadata[] {
  return TOOLS.filter((tool) => tool.category === category);
}

export interface ToolSearchMatch {
  tool: ToolMetadata;
  score: number;
  nameIndices: number[];
}

export function searchTools(query: string): ToolSearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return TOOLS.map((tool) => ({ tool, score: 0, nameIndices: [] }));
  }

  const results: ToolSearchMatch[] = [];

  for (const tool of TOOLS) {
    const nameMatch = fuzzyMatch(trimmed, tool.name);
    const descMatch = fuzzyMatch(trimmed, tool.description);
    const catLabel = CATEGORY_MAP[tool.category]?.label ?? tool.category;
    const catMatch = fuzzyMatch(trimmed, catLabel);

    let bestKeywordScore = -Infinity;
    for (const kw of tool.keywords) {
      const m = fuzzyMatch(trimmed, kw);
      if (m.matched && m.score > bestKeywordScore) {
        bestKeywordScore = m.score;
      }
    }

    const candidates: number[] = [];
    if (nameMatch.matched) candidates.push(nameMatch.score * 1.4 + 30);
    if (bestKeywordScore > -Infinity) candidates.push(bestKeywordScore * 1.15 + 15);
    if (catMatch.matched) candidates.push(catMatch.score * 0.9 + 5);
    if (descMatch.matched) candidates.push(descMatch.score * 0.75);

    if (candidates.length > 0) {
      results.push({
        tool,
        score: Math.max(...candidates),
        nameIndices: nameMatch.matched ? nameMatch.indices : [],
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
