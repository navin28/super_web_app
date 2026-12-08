import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  GitMerge,
  Globe,
  Plus,
  Radio,
  Terminal,
  Trash2,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard, SplitPaneEditor, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';

type ClientTarget = 'claude-desktop' | 'cursor' | 'windsurf' | 'cli' | 'vscode';
type TransportType = 'stdio' | 'http' | 'sse';

interface KeyValPair {
  key: string;
  value: string;
}

interface McpServerEntry {
  id: string;
  name: string;
  transport: TransportType;
  command: string;
  argsText: string;
  url: string;
  env: KeyValPair[];
  headers: KeyValPair[];
  disabled?: boolean;
}

interface SavedPreset {
  id: string;
  label: string;
  target: ClientTarget;
  servers: McpServerEntry[];
}

const PRESET_STORAGE_KEY = 'localforge:mcp-presets';

const CLIENT_TARGETS: Record<
  ClientTarget,
  { label: string; rootKey: 'mcpServers' | 'servers'; filename: string; pathHint: string }
> = {
  'claude-desktop': {
    label: 'Claude Desktop',
    rootKey: 'mcpServers',
    filename: 'claude_desktop_config.json',
    pathHint: '~/Library/Application Support/Claude/claude_desktop_config.json',
  },
  cursor: {
    label: 'Cursor',
    rootKey: 'mcpServers',
    filename: 'mcp.json',
    pathHint: '.cursor/mcp.json',
  },
  windsurf: {
    label: 'Windsurf',
    rootKey: 'mcpServers',
    filename: 'mcp_config.json',
    pathHint: '~/.codeium/windsurf/mcp_config.json',
  },
  cli: {
    label: 'Claude Code / CLI',
    rootKey: 'mcpServers',
    filename: '.mcp.json',
    pathHint: './.mcp.json (project root)',
  },
  vscode: {
    label: 'VS Code',
    rootKey: 'servers',
    filename: 'mcp.json',
    pathHint: '.vscode/mcp.json',
  },
};

const QUICK_TEMPLATES: Array<{ label: string; entry: Omit<McpServerEntry, 'id'> }> = [
  {
    label: 'Filesystem (npx)',
    entry: {
      name: 'filesystem',
      transport: 'stdio',
      command: 'npx',
      argsText: '-y\n@modelcontextprotocol/server-filesystem\n/path/to/workspace',
      url: '',
      env: [],
      headers: [],
    },
  },
  {
    label: 'GitHub (npx)',
    entry: {
      name: 'github',
      transport: 'stdio',
      command: 'npx',
      argsText: '-y\n@modelcontextprotocol/server-github',
      url: '',
      env: [{ key: 'GITHUB_PERSONAL_ACCESS_TOKEN', value: '${GITHUB_TOKEN}' }],
      headers: [],
    },
  },
  {
    label: 'Fetch (uvx)',
    entry: {
      name: 'fetch',
      transport: 'stdio',
      command: 'uvx',
      argsText: 'mcp-server-fetch',
      url: '',
      env: [],
      headers: [],
    },
  },
  {
    label: 'Postgres (npx)',
    entry: {
      name: 'postgres',
      transport: 'stdio',
      command: 'npx',
      argsText: '-y\n@modelcontextprotocol/server-postgres\npostgresql://localhost/mydb',
      url: '',
      env: [],
      headers: [],
    },
  },
  {
    label: 'Streamable HTTP',
    entry: {
      name: 'local-api',
      transport: 'http',
      command: '',
      argsText: '',
      url: 'http://localhost:8000/mcp',
      env: [],
      headers: [{ key: 'Authorization', value: 'Bearer ${MCP_API_TOKEN}' }],
    },
  },
  {
    label: 'Remote SSE',
    entry: {
      name: 'docs-sse',
      transport: 'sse',
      command: '',
      argsText: '',
      url: 'http://localhost:3001/sse',
      env: [],
      headers: [],
    },
  },
];

const INITIAL_SERVERS: McpServerEntry[] = [
  {
    id: 'srv-1',
    name: 'filesystem',
    transport: 'stdio',
    command: 'npx',
    argsText: '-y\n@modelcontextprotocol/server-filesystem\n./src',
    url: '',
    env: [],
    headers: [],
  },
  {
    id: 'srv-2',
    name: 'local-gateway',
    transport: 'http',
    command: '',
    argsText: '',
    url: 'http://localhost:8000/mcp',
    env: [],
    headers: [{ key: 'Authorization', value: 'Bearer ${LOCAL_GATEWAY_TOKEN}' }],
  },
];

const SAMPLE_MERGE_A = JSON.stringify(
  {
    mcpServers: {
      filesystem: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '/Users/dev/project'],
      },
      github: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_TOKEN}' },
      },
    },
  },
  null,
  2
);

const SAMPLE_MERGE_B = JSON.stringify(
  {
    mcpServers: {
      github: {
        type: 'http',
        url: 'https://api.githubcopilot.com/mcp/',
        headers: { Authorization: 'Bearer ${GITHUB_TOKEN}' },
      },
      fetch: {
        command: 'uvx',
        args: ['mcp-server-fetch'],
      },
    },
  },
  null,
  2
);

function serializeConfig(servers: McpServerEntry[], target: ClientTarget): string {
  const rootKey = CLIENT_TARGETS[target].rootKey;
  const serverMap: Record<string, Record<string, unknown>> = {};

  for (const srv of servers) {
    const key = srv.name.trim() || 'unnamed-server';
    if (srv.transport === 'stdio') {
      const args = srv.argsText
        .split('\n')
        .map((a) => a.trim())
        .filter(Boolean);
      const envObj: Record<string, string> = {};
      for (const pair of srv.env) {
        if (pair.key.trim()) envObj[pair.key.trim()] = pair.value;
      }

      const obj: Record<string, unknown> = {};
      if (target === 'cli' || target === 'vscode') {
        obj.type = 'stdio';
      }
      obj.command = srv.command.trim();
      obj.args = args;
      if (Object.keys(envObj).length > 0) obj.env = envObj;
      if (srv.disabled) obj.disabled = true;
      serverMap[key] = obj;
    } else {
      const headersObj: Record<string, string> = {};
      for (const pair of srv.headers) {
        if (pair.key.trim()) headersObj[pair.key.trim()] = pair.value;
      }

      const obj: Record<string, unknown> = {};
      if (srv.transport === 'http') {
        obj.type = target === 'windsurf' ? 'streamableHttp' : 'http';
        if (target === 'windsurf') {
          obj.serverUrl = srv.url.trim();
        } else {
          obj.url = srv.url.trim();
        }
      } else {
        obj.type = 'sse';
        if (target === 'windsurf') {
          obj.serverUrl = srv.url.trim();
        } else {
          obj.url = srv.url.trim();
        }
      }

      if (Object.keys(headersObj).length > 0) obj.headers = headersObj;
      if (srv.disabled) obj.disabled = true;
      serverMap[key] = obj;
    }
  }

  return JSON.stringify({ [rootKey]: serverMap }, null, 2);
}

function validateServers(servers: McpServerEntry[]): string[] {
  const issues: string[] = [];
  const seenNames = new Set<string>();

  for (const srv of servers) {
    const name = srv.name.trim();
    if (!name) {
      issues.push('One or more servers have an empty name.');
    } else if (seenNames.has(name)) {
      issues.push(`Duplicate server name "${name}" — keys will collide in JSON.`);
    } else {
      seenNames.add(name);
    }

    if (srv.transport === 'stdio') {
      if (!srv.command.trim()) {
        issues.push(`Server "${name || 'unnamed'}" is missing a stdio command (e.g. npx, uvx).`);
      }
      for (const pair of srv.env) {
        if (
          pair.value &&
          !pair.value.includes('${') &&
          pair.value.length > 20 &&
          /(token|key|secret|pass)/i.test(pair.key)
        ) {
          issues.push(
            `Server "${name}" env "${pair.key}" looks hardcoded — consider using \${${pair.key}}.`
          );
        }
      }
    } else {
      if (!srv.url.trim()) {
        issues.push(`Server "${name || 'unnamed'}" is missing an endpoint URL.`);
      } else if (!/^https?:\/\/.+/i.test(srv.url.trim())) {
        issues.push(`Server "${name}" URL should start with http:// or https://.`);
      }
    }
  }

  return issues;
}

function loadSavedPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function McpConfigGenerator() {
  const { success, error } = useToast();
  const [activeTab, setActiveTab] = useState<'builder' | 'merger'>('builder');
  const [target, setTarget] = useState<ClientTarget>('cursor');
  const [servers, setServers] = useState<McpServerEntry[]>(INITIAL_SERVERS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_SERVERS[0].id);
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(() => loadSavedPresets());
  const [presetName, setPresetName] = useState('');

  // Merger state
  const [mergeBase, setMergeBase] = useState(SAMPLE_MERGE_A);
  const [mergeIncoming, setMergeIncoming] = useState(SAMPLE_MERGE_B);
  const [conflictPolicy, setConflictPolicy] = useState<'incoming' | 'base' | 'rename'>('incoming');

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedId) ?? servers[0] ?? null,
    [servers, selectedId]
  );

  const generatedJson = useMemo(() => serializeConfig(servers, target), [servers, target]);
  const validationIssues = useMemo(() => validateServers(servers), [servers]);

  const addServer = (template?: Omit<McpServerEntry, 'id'>) => {
    const id = `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const baseName = template?.name ?? `server-${servers.length + 1}`;
    let finalName = baseName;
    let suffix = 2;
    while (servers.some((s) => s.name === finalName)) {
      finalName = `${baseName}-${suffix++}`;
    }

    const entry: McpServerEntry = template
      ? { ...template, id, name: finalName, env: [...template.env], headers: [...template.headers] }
      : {
          id,
          name: finalName,
          transport: 'stdio',
          command: 'npx',
          argsText: '-y\n@modelcontextprotocol/server-everything',
          url: '',
          env: [],
          headers: [],
        };

    setServers((prev) => [...prev, entry]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Partial<McpServerEntry>) => {
    if (!selectedServer) return;
    setServers((prev) => prev.map((s) => (s.id === selectedServer.id ? { ...s, ...patch } : s)));
  };

  const removeServer = (id: string) => {
    setServers((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? '');
      }
      return next;
    });
  };

  const savePresetLocally = () => {
    const label = presetName.trim() || `${CLIENT_TARGETS[target].label} (${servers.length} servers)`;
    const next: SavedPreset[] = [
      { id: `${Date.now()}`, label, target, servers },
      ...savedPresets.slice(0, 9),
    ];
    setSavedPresets(next);
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
      setPresetName('');
      success('Saved MCP preset locally', 'Stored in browser localStorage on request.');
    } catch {
      error('Could not save preset', 'Browser storage quota exceeded.');
    }
  };

  const deletePreset = (id: string) => {
    const next = savedPresets.filter((p) => p.id !== id);
    setSavedPresets(next);
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Config merger computation
  const mergeResult = useMemo(() => {
    try {
      const parsedA = JSON.parse(mergeBase) as Record<string, unknown>;
      const parsedB = JSON.parse(mergeIncoming) as Record<string, unknown>;

      const extractMap = (obj: Record<string, unknown>): Record<string, unknown> => {
        if (obj.mcpServers && typeof obj.mcpServers === 'object') {
          return obj.mcpServers as Record<string, unknown>;
        }
        if (obj.servers && typeof obj.servers === 'object') {
          return obj.servers as Record<string, unknown>;
        }
        return obj;
      };

      const mapA = extractMap(parsedA);
      const mapB = extractMap(parsedB);
      const merged: Record<string, unknown> = { ...mapA };
      const conflicts: string[] = [];

      for (const [key, val] of Object.entries(mapB)) {
        if (key in merged) {
          conflicts.push(key);
          if (conflictPolicy === 'incoming') {
            merged[key] = val;
          } else if (conflictPolicy === 'rename') {
            let candidate = `${key}_2`;
            let n = 3;
            while (candidate in merged) candidate = `${key}_${n++}`;
            merged[candidate] = val;
          }
          // if 'base', keep existing
        } else {
          merged[key] = val;
        }
      }

      const rootKey = CLIENT_TARGETS[target].rootKey;
      return {
        ok: true as const,
        output: JSON.stringify({ [rootKey]: merged }, null, 2),
        conflicts,
        totalServers: Object.keys(merged).length,
        error: '',
      };
    } catch (err) {
      return {
        ok: false as const,
        output: '',
        conflicts: [] as string[],
        totalServers: 0,
        error: err instanceof Error ? err.message : 'Invalid JSON in one of the inputs.',
      };
    }
  }, [mergeBase, mergeIncoming, conflictPolicy, target]);

  const activeClientMeta = CLIENT_TARGETS[target];

  return (
    <div className="space-y-4">
      {/* Top Mode + Target Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setActiveTab('builder')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
                activeTab === 'builder'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Visual Config Builder</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('merger')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
                activeTab === 'merger'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <GitMerge className="h-3.5 w-3.5" />
              <span>JSON Config Merger</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-zinc-400">Client format:</span>
          <select
            aria-label="Target MCP client"
            value={target}
            onChange={(e) => setTarget(e.target.value as ClientTarget)}
            className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            {(Object.keys(CLIENT_TARGETS) as ClientTarget[]).map((k) => (
              <option key={k} value={k}>
                {CLIENT_TARGETS[k].label} ({CLIENT_TARGETS[k].filename})
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeTab === 'builder' ? (
        <>
          {/* Quick Templates Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-slate-500 dark:text-zinc-400">Add template:</span>
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => addServer(tpl.entry)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
                >
                  <Plus className="h-3 w-3" />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name..."
                className="h-7 w-32 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              />
              <button
                type="button"
                onClick={savePresetLocally}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Bookmark className="h-3.5 w-3.5 text-emerald-500" />
                <span>Save Preset</span>
              </button>
            </div>
          </div>

          {savedPresets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/40">
              <span className="font-medium text-slate-500 dark:text-zinc-400">Saved presets:</span>
              {savedPresets.map((preset) => (
                <span
                  key={preset.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTarget(preset.target);
                      setServers(preset.servers);
                      setSelectedId(preset.servers[0]?.id ?? '');
                      success(`Loaded preset "${preset.label}"`);
                    }}
                    className="font-medium text-slate-700 hover:text-emerald-600 dark:text-zinc-200 dark:hover:text-emerald-400"
                  >
                    {preset.label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete preset ${preset.label}`}
                    onClick={() => deletePreset(preset.id)}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Main 3-Column / Split Builder */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Server List + Form */}
            <div className="space-y-4 lg:col-span-7">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                {/* Server Selector List */}
                <div className="sm:col-span-4">
                  <PaneCard
                    title="Servers"
                    subtitle={`${servers.length}`}
                    className="min-h-[420px]"
                    actions={
                      <button
                        type="button"
                        onClick={() => addServer()}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                      >
                        <Plus className="h-3 w-3" />
                        New
                      </button>
                    }
                  >
                    <div className="space-y-1 p-2">
                      {servers.map((srv) => {
                        const active = srv.id === selectedServer?.id;
                        const Icon =
                          srv.transport === 'stdio'
                            ? Terminal
                            : srv.transport === 'http'
                              ? Globe
                              : Radio;
                        return (
                          <div
                            key={srv.id}
                            className={cn(
                              'flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-xs transition-colors',
                              active
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedId(srv.id)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                              <div className="min-w-0">
                                <p className="truncate font-mono font-medium">
                                  {srv.name || 'unnamed'}
                                </p>
                                <p className="text-[10px] uppercase opacity-70">{srv.transport}</p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeServer(srv.id)}
                              aria-label={`Remove ${srv.name}`}
                              className="rounded p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </PaneCard>
                </div>

                {/* Selected Server Editor */}
                <div className="sm:col-span-8">
                  <PaneCard
                    title={selectedServer ? `Edit: ${selectedServer.name}` : 'Server Editor'}
                    subtitle={selectedServer?.transport}
                    className="min-h-[420px]"
                  >
                    {!selectedServer ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        Click &ldquo;New&rdquo; or pick a template above to add an MCP server.
                      </div>
                    ) : (
                      <div className="space-y-3.5 p-4 text-xs">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="block space-y-1">
                            <span className="font-medium text-slate-700 dark:text-zinc-300">
                              Server Key Name
                            </span>
                            <input
                              type="text"
                              value={selectedServer.name}
                              onChange={(e) => updateSelected({ name: e.target.value })}
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="font-medium text-slate-700 dark:text-zinc-300">
                              Transport
                            </span>
                            <select
                              value={selectedServer.transport}
                              onChange={(e) =>
                                updateSelected({ transport: e.target.value as TransportType })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                            >
                              <option value="stdio">stdio (npx / uvx / local binary)</option>
                              <option value="http">Streamable HTTP</option>
                              <option value="sse">SSE (Server-Sent Events)</option>
                            </select>
                          </label>
                        </div>

                        {selectedServer.transport === 'stdio' ? (
                          <>
                            <label className="block space-y-1">
                              <span className="font-medium text-slate-700 dark:text-zinc-300">
                                Command
                              </span>
                              <input
                                type="text"
                                value={selectedServer.command}
                                onChange={(e) => updateSelected({ command: e.target.value })}
                                placeholder="npx, uvx, node, python, docker..."
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                              />
                            </label>

                            <label className="block space-y-1">
                              <span className="font-medium text-slate-700 dark:text-zinc-300">
                                Arguments (one per line)
                              </span>
                              <textarea
                                rows={3}
                                value={selectedServer.argsText}
                                onChange={(e) => updateSelected({ argsText: e.target.value })}
                                placeholder="-y&#10;@modelcontextprotocol/server-filesystem&#10;./src"
                                spellCheck={false}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                              />
                            </label>

                            {/* Env Vars */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-slate-700 dark:text-zinc-300">
                                  Environment Variables
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelected({
                                      env: [...selectedServer.env, { key: '', value: '' }],
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                                >
                                  <Plus className="h-3 w-3" /> Add env var
                                </button>
                              </div>
                              {selectedServer.env.map((pair, idx) => (
                                <div key={idx} className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={pair.key}
                                    placeholder="KEY"
                                    onChange={(e) => {
                                      const next = [...selectedServer.env];
                                      next[idx] = { ...pair, key: e.target.value };
                                      updateSelected({ env: next });
                                    }}
                                    className="w-2/5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <input
                                    type="text"
                                    value={pair.value}
                                    placeholder="${SECRET_VAR}"
                                    onChange={(e) => {
                                      const next = [...selectedServer.env];
                                      next[idx] = { ...pair, value: e.target.value };
                                      updateSelected({ env: next });
                                    }}
                                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelected({
                                        env: selectedServer.env.filter((_, i) => i !== idx),
                                      })
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-500"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </>
                        ) : (
                          <>
                            <label className="block space-y-1">
                              <span className="font-medium text-slate-700 dark:text-zinc-300">
                                Endpoint URL
                              </span>
                              <input
                                type="url"
                                value={selectedServer.url}
                                onChange={(e) => updateSelected({ url: e.target.value })}
                                placeholder="http://localhost:8000/mcp"
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                              />
                            </label>

                            {/* Custom HTTP Headers */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-slate-700 dark:text-zinc-300">
                                  HTTP Headers
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelected({
                                      headers: [...selectedServer.headers, { key: '', value: '' }],
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                                >
                                  <Plus className="h-3 w-3" /> Add header
                                </button>
                              </div>
                              {selectedServer.headers.map((pair, idx) => (
                                <div key={idx} className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={pair.key}
                                    placeholder="Authorization"
                                    onChange={(e) => {
                                      const next = [...selectedServer.headers];
                                      next[idx] = { ...pair, key: e.target.value };
                                      updateSelected({ headers: next });
                                    }}
                                    className="w-2/5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <input
                                    type="text"
                                    value={pair.value}
                                    placeholder="Bearer ${API_TOKEN}"
                                    onChange={(e) => {
                                      const next = [...selectedServer.headers];
                                      next[idx] = { ...pair, value: e.target.value };
                                      updateSelected({ headers: next });
                                    }}
                                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelected({
                                        headers: selectedServer.headers.filter((_, i) => i !== idx),
                                      })
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-500"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </PaneCard>
                </div>
              </div>

              {/* Validation Box */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
                {validationIssues.length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Valid {activeClientMeta.label} configuration — target path:{' '}
                      <code className="font-mono">{activeClientMeta.pathHint}</code>
                    </span>
                  </div>
                ) : (
                  <ul className="space-y-1.5 text-amber-700 dark:text-amber-300">
                    {validationIssues.map((msg, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{msg}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Generated JSON Output */}
            <div className="lg:col-span-5">
              <PaneCard
                title={`Generated ${activeClientMeta.filename}`}
                subtitle={activeClientMeta.rootKey}
                className="min-h-[480px]"
                actions={
                  <>
                    <CopyButton
                      value={generatedJson}
                      toastMessage={`Copied ${activeClientMeta.filename}`}
                    />
                    <DownloadButton
                      content={generatedJson}
                      filename={activeClientMeta.filename}
                      mimeType="application/json;charset=utf-8"
                      label="Export"
                    />
                  </>
                }
                footer={
                  <>
                    <span>{servers.length} server(s)</span>
                    <span>{generatedJson.split('\n').length} lines</span>
                  </>
                }
              >
                <textarea
                  readOnly
                  value={generatedJson}
                  spellCheck={false}
                  className="h-full min-h-[400px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
                />
              </PaneCard>
            </div>
          </div>
        </>
      ) : (
        /* Config Merger Tab */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-600 dark:text-zinc-300">
                Duplicate server key conflict strategy:
              </span>
              {(
                [
                  ['incoming', 'Prefer Incoming'],
                  ['base', 'Keep Existing'],
                  ['rename', 'Keep Both (_2 suffix)'],
                ] as const
              ).map(([policy, label]) => (
                <button
                  key={policy}
                  type="button"
                  onClick={() => setConflictPolicy(policy)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 font-medium transition-colors',
                    conflictPolicy === policy
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 text-slate-500 hover:text-slate-800 dark:border-zinc-800 dark:text-zinc-400'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {mergeResult.ok && mergeResult.conflicts.length > 0 && (
              <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                Resolved {mergeResult.conflicts.length} key collision(s):{' '}
                {mergeResult.conflicts.join(', ')}
              </span>
            )}
          </div>

          <SplitPaneEditor
            minHeightClass="min-h-[260px]"
            leftTitle="Existing mcp.json (Base)"
            leftValue={mergeBase}
            onLeftChange={setMergeBase}
            rightTitle="Incoming mcp.json (To Merge)"
            rightValue={mergeIncoming}
            onRightChange={setMergeIncoming}
            rightReadOnly={false}
          />

          <PaneCard
            title={`Merged ${activeClientMeta.filename}`}
            subtitle={
              mergeResult.ok ? `${mergeResult.totalServers} total servers` : 'JSON parse error'
            }
            className="min-h-[280px]"
            actions={
              <>
                <CopyButton
                  value={mergeResult.output}
                  disabled={!mergeResult.ok}
                  toastMessage="Copied merged MCP config"
                />
                <DownloadButton
                  content={mergeResult.output}
                  filename={activeClientMeta.filename}
                  mimeType="application/json;charset=utf-8"
                  disabled={!mergeResult.ok}
                  label="Export"
                />
              </>
            }
          >
            {mergeResult.ok ? (
              <textarea
                readOnly
                value={mergeResult.output}
                spellCheck={false}
                className="h-full min-h-[220px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
              />
            ) : (
              <div className="p-4 font-mono text-xs text-rose-500">{mergeResult.error}</div>
            )}
          </PaneCard>
        </div>
      )}
    </div>
  );
}
