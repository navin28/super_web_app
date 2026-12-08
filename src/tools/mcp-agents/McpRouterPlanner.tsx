import { useMemo, useState } from 'react';
import { dump as dumpYaml } from 'js-yaml';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  Server,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';

type AccessTag = 'read-only' | 'write' | 'destructive';
type ExportFormat = 'litellm' | 'fastmcp' | 'gateway-json';

interface ImportedTool {
  name: string;
  description?: string;
  access: AccessTag;
  enabled: boolean;
}

interface McpServerBucket {
  id: string;
  serverName: string;
  prefix: string;
  endpoint: string;
  tools: ImportedTool[];
}

function inferAccessTag(
  name: string,
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
): AccessTag {
  if (annotations?.destructiveHint) return 'destructive';
  if (annotations?.readOnlyHint) return 'read-only';
  if (/^(delete|remove|drop|destroy|purge|truncate|kill|force_|exec|run_shell|eval)/i.test(name)) {
    return 'destructive';
  }
  if (/^(get|list|search|read|fetch|query|describe|inspect|find|show|check)/i.test(name)) {
    return 'read-only';
  }
  return 'write';
}

const INITIAL_SERVERS: McpServerBucket[] = [
  {
    id: 'srv-gh',
    serverName: 'github',
    prefix: '',
    endpoint: 'npx -y @modelcontextprotocol/server-github',
    tools: [
      { name: 'search_issues', description: 'Search GitHub issues and PRs', access: 'read-only', enabled: true },
      { name: 'create_issue', description: 'Create a new repository issue', access: 'write', enabled: true },
      { name: 'get_file_contents', description: 'Read a file from a repo', access: 'read-only', enabled: true },
      { name: 'delete_branch', description: 'Permanently delete a git branch', access: 'destructive', enabled: true },
    ],
  },
  {
    id: 'srv-linear',
    serverName: 'linear',
    prefix: '',
    endpoint: 'https://mcp.linear.app/sse',
    tools: [
      { name: 'search_issues', description: 'Search Linear tickets', access: 'read-only', enabled: true },
      { name: 'create_issue', description: 'Create a Linear ticket', access: 'write', enabled: true },
      { name: 'list_teams', description: 'List workspace teams', access: 'read-only', enabled: true },
      { name: 'delete_issue', description: 'Delete a Linear ticket permanently', access: 'destructive', enabled: true },
    ],
  },
  {
    id: 'srv-pg',
    serverName: 'postgres',
    prefix: 'pg',
    endpoint: 'npx -y @modelcontextprotocol/server-postgres',
    tools: [
      { name: 'query', description: 'Execute read-only SQL query', access: 'read-only', enabled: true },
      { name: 'describe_table', description: 'Inspect schema columns and indexes', access: 'read-only', enabled: true },
      { name: 'drop_table', description: 'Drop a database table', access: 'destructive', enabled: false },
    ],
  },
];

function parseToolListJson(raw: string): ImportedTool[] {
  const parsed = JSON.parse(raw) as unknown;
  let arr: unknown[] = [];

  if (Array.isArray(parsed)) {
    arr = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.tools)) {
      arr = obj.tools;
    } else if (
      obj.result &&
      typeof obj.result === 'object' &&
      Array.isArray((obj.result as Record<string, unknown>).tools)
    ) {
      arr = (obj.result as Record<string, unknown>).tools as unknown[];
    }
  }

  return arr
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const name = String(item.name ?? '').trim();
      const description = typeof item.description === 'string' ? item.description : '';
      const annotations =
        item.annotations && typeof item.annotations === 'object'
          ? (item.annotations as { readOnlyHint?: boolean; destructiveHint?: boolean })
          : undefined;
      return {
        name,
        description,
        access: inferAccessTag(name, annotations),
        enabled: true,
      };
    })
    .filter((t) => Boolean(t.name));
}

export default function McpRouterPlanner() {
  const { success, error } = useToast();
  const [servers, setServers] = useState<McpServerBucket[]>(INITIAL_SERVERS);
  const [separator, setSeparator] = useState<'__' | '.' | '/' | '_'>('__');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('litellm');
  const [filterMode, setFilterMode] = useState<'all' | 'collisions' | 'destructive' | 'read-only'>('all');

  // Import modal/panel state
  const [showImporter, setShowImporter] = useState(false);
  const [importServerName, setImportServerName] = useState('slack');
  const [importPrefix, setImportPrefix] = useState('slack');
  const [importEndpoint, setImportEndpoint] = useState('http://localhost:8080/mcp');
  const [importJson, setImportJson] = useState(
    JSON.stringify(
      {
        tools: [
          { name: 'list_channels', description: 'List workspace channels', annotations: { readOnlyHint: true } },
          { name: 'post_message', description: 'Post message to a channel' },
          { name: 'delete_message', description: 'Delete a message', annotations: { destructiveHint: true } },
        ],
      },
      null,
      2
    )
  );

  // Flatten all tools and compute collisions
  const routedEntries = useMemo(() => {
    const flat = servers.flatMap((srv) =>
      srv.tools.map((tool, toolIdx) => {
        const routedName = srv.prefix.trim()
          ? `${srv.prefix.trim()}${separator}${tool.name}`
          : tool.name;
        return {
          serverId: srv.id,
          serverName: srv.serverName,
          prefix: srv.prefix,
          toolIdx,
          tool,
          routedName,
        };
      })
    );

    const counts = new Map<string, number>();
    for (const item of flat) {
      if (!item.tool.enabled) continue;
      counts.set(item.routedName, (counts.get(item.routedName) ?? 0) + 1);
    }

    return flat.map((item) => ({
      ...item,
      isColliding: item.tool.enabled && (counts.get(item.routedName) ?? 0) > 1,
    }));
  }, [servers, separator]);

  const collisionCount = useMemo(
    () => routedEntries.filter((e) => e.isColliding).length,
    [routedEntries]
  );

  const filteredEntries = useMemo(() => {
    if (filterMode === 'collisions') return routedEntries.filter((e) => e.isColliding);
    if (filterMode === 'destructive') return routedEntries.filter((e) => e.tool.access === 'destructive');
    if (filterMode === 'read-only') return routedEntries.filter((e) => e.tool.access === 'read-only');
    return routedEntries;
  }, [routedEntries, filterMode]);

  const autoNamespaceCollisions = () => {
    const collidingServerIds = new Set(
      routedEntries.filter((e) => e.isColliding).map((e) => e.serverId)
    );
    if (collidingServerIds.size === 0) return;

    setServers((prev) =>
      prev.map((srv) => {
        if (!collidingServerIds.has(srv.id) || srv.prefix.trim()) return srv;
        const autoPrefix = srv.serverName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        return { ...srv, prefix: autoPrefix };
      })
    );
    success('Auto-namespaced colliding servers', 'All tool names are now unique.');
  };

  const handleImportServer = () => {
    try {
      const tools = parseToolListJson(importJson);
      if (tools.length === 0) {
        error('No tools found', 'Expected a tools array or MCP tools/list response.');
        return;
      }
      const next: McpServerBucket = {
        id: `srv-${Date.now()}`,
        serverName: importServerName.trim() || `server-${servers.length + 1}`,
        prefix: importPrefix.trim(),
        endpoint: importEndpoint.trim() || 'http://localhost:8000/mcp',
        tools,
      };
      setServers((prev) => [...prev, next]);
      setShowImporter(false);
      success(`Imported ${tools.length} tool(s) from "${next.serverName}"`);
    } catch (err) {
      error('Invalid JSON', err instanceof Error ? err.message : 'Failed to parse tools list.');
    }
  };

  const updateServerPrefix = (serverId: string, prefix: string) => {
    setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, prefix } : s)));
  };

  const removeServer = (serverId: string) => {
    setServers((prev) => prev.filter((s) => s.id !== serverId));
  };

  const cycleToolAccess = (serverId: string, toolIdx: number) => {
    const order: AccessTag[] = ['read-only', 'write', 'destructive'];
    setServers((prev) =>
      prev.map((srv) => {
        if (srv.id !== serverId) return srv;
        const tools = srv.tools.map((t, idx) => {
          if (idx !== toolIdx) return t;
          const nextAccess = order[(order.indexOf(t.access) + 1) % order.length];
          return { ...t, access: nextAccess };
        });
        return { ...srv, tools };
      })
    );
  };

  const toggleToolEnabled = (serverId: string, toolIdx: number) => {
    setServers((prev) =>
      prev.map((srv) => {
        if (srv.id !== serverId) return srv;
        const tools = srv.tools.map((t, idx) =>
          idx === toolIdx ? { ...t, enabled: !t.enabled } : t
        );
        return { ...srv, tools };
      })
    );
  };

  const exportedConfig = useMemo(() => {
    if (exportFormat === 'litellm') {
      const mcpServers: Record<string, Record<string, unknown>> = {};
      for (const srv of servers) {
        const enabledTools = srv.tools.filter((t) => t.enabled);
        const destructiveTools = enabledTools
          .filter((t) => t.access === 'destructive')
          .map((t) => (srv.prefix ? `${srv.prefix}${separator}${t.name}` : t.name));

        mcpServers[srv.serverName] = {
          url: srv.endpoint,
          alias: srv.prefix || srv.serverName,
          allowed_tools: enabledTools.map((t) => t.name),
          ...(destructiveTools.length > 0 ? { require_approval: destructiveTools } : {}),
        };
      }
      return dumpYaml({ mcp_servers: mcpServers }, { indent: 2, lineWidth: 100 });
    }

    if (exportFormat === 'fastmcp') {
      const lines: string[] = [
        `# FastMCP Composite Gateway (auto-generated by LocalForge)`,
        `from fastmcp import FastMCP`,
        ``,
        `gateway = FastMCP("localforge-mcp-gateway")`,
        ``,
      ];
      for (const srv of servers) {
        const enabledTools = srv.tools.filter((t) => t.enabled);
        const destructiveNames = enabledTools
          .filter((t) => t.access === 'destructive')
          .map((t) => t.name);
        lines.push(`# Server: ${srv.serverName} (${srv.endpoint})`);
        lines.push(
          `# Mount prefix: ${srv.prefix ? `"${srv.prefix}" (sep: "${separator}")` : 'None (root namespace)'}`
        );
        lines.push(
          `ALLOWED_${srv.serverName.toUpperCase().replace(/[^A-Z0-9]/g, '_')} = ${JSON.stringify(
            enabledTools.map((t) => t.name)
          )}`
        );
        if (destructiveNames.length > 0) {
          lines.push(
            `DESTRUCTIVE_${srv.serverName.toUpperCase().replace(/[^A-Z0-9]/g, '_')} = ${JSON.stringify(
              destructiveNames
            )}`
          );
        }
        lines.push(
          `# gateway.mount("${srv.prefix || srv.serverName}", ${srv.serverName}_mcp, as_proxy=True)`
        );
        lines.push('');
      }
      return lines.join('\n');
    }

    const routes = routedEntries
      .filter((e) => e.tool.enabled)
      .map((e) => ({
        routedName: e.routedName,
        server: e.serverName,
        originalTool: e.tool.name,
        access: e.tool.access,
        requireApproval: e.tool.access === 'destructive',
      }));

    return JSON.stringify(
      {
        separator,
        totalEnabledTools: routes.length,
        hasCollisions: collisionCount > 0,
        routes,
      },
      null,
      2
    );
  }, [servers, separator, exportFormat, routedEntries, collisionCount]);

  const exportFileMeta: Record<ExportFormat, { filename: string; mime: string }> = {
    litellm: { filename: 'litellm-mcp-router.yaml', mime: 'text/yaml' },
    fastmcp: { filename: 'fastmcp_gateway.py', mime: 'text/x-python' },
    'gateway-json': { filename: 'mcp-routes.json', mime: 'application/json' },
  };

  return (
    <div className="space-y-4">
      {/* Collision Alert & Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2.5">
          {collisionCount > 0 ? (
            <div className="inline-flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{collisionCount} colliding tool entries detected</span>
              <button
                type="button"
                onClick={autoNamespaceCollisions}
                className="ml-1 inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                <Sparkles className="h-3 w-3" />
                Auto-Namespace
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>Zero tool-name collisions across {servers.length} server(s)</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
            <span>Separator:</span>
            <select
              value={separator}
              onChange={(e) => setSeparator(e.target.value as '__' | '.' | '/' | '_')}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="__">__ (double underscore)</option>
              <option value=".">. (dot)</option>
              <option value="/">/ (slash)</option>
              <option value="_">_ (underscore)</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setShowImporter((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Import Server tools/list</span>
          </button>
        </div>
      </div>

      {/* Collapsible Server Importer */}
      {showImporter && (
        <div className="rounded-xl border border-emerald-500/30 bg-white p-4 dark:bg-zinc-900/80">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
            Import MCP Server Tool List JSON
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-600 dark:text-zinc-400">Server Name</span>
              <input
                type="text"
                value={importServerName}
                onChange={(e) => setImportServerName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600 dark:text-zinc-400">
                Namespace Prefix (optional)
              </span>
              <input
                type="text"
                value={importPrefix}
                onChange={(e) => setImportPrefix(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600 dark:text-zinc-400">
                Command or URL
              </span>
              <input
                type="text"
                value={importEndpoint}
                onChange={(e) => setImportEndpoint(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            spellCheck={false}
            placeholder='Paste {"tools": [...]} or JSON-RPC tools/list response...'
            className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImporter(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportServer}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Import Server
            </button>
          </div>
        </div>
      )}

      {/* Server Namespace Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {servers.map((srv) => (
          <div
            key={srv.id}
            className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-sky-500" />
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                    {srv.serverName}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                    {srv.tools.filter((t) => t.enabled).length}/{srv.tools.length} tools active
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeServer(srv.id)}
                aria-label={`Remove ${srv.serverName}`}
                className="rounded p-1 text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <span className="shrink-0 text-slate-500 dark:text-zinc-400">Prefix:</span>
              <input
                type="text"
                value={srv.prefix}
                onChange={(e) => updateServerPrefix(srv.id, e.target.value)}
                placeholder="(none — root)"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              />
            </label>
          </div>
        ))}
      </div>

      {/* Routing Table + Config Export */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PaneCard
            title="Unified Routed Tool Table"
            subtitle="click safety badge to cycle"
            className="min-h-[440px]"
            actions={
              <div className="flex items-center gap-1 text-[11px]">
                {(
                  [
                    ['all', 'All'],
                    ['collisions', 'Collisions'],
                    ['destructive', 'Destructive'],
                    ['read-only', 'Read-Only'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterMode(key)}
                    className={cn(
                      'rounded-md px-2 py-0.5 font-medium transition-colors',
                      filterMode === key
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 hover:bg-slate-200/60 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                  <tr>
                    <th className="w-10 px-3 py-2 text-center">On</th>
                    <th className="px-3 py-2 font-medium">Routed Name</th>
                    <th className="px-3 py-2 font-medium">Server</th>
                    <th className="px-3 py-2 font-medium">Safety Tag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {filteredEntries.map((entry) => (
                    <tr
                      key={`${entry.serverId}-${entry.toolIdx}`}
                      className={cn(
                        !entry.tool.enabled && 'opacity-45',
                        entry.isColliding && 'bg-rose-500/8 dark:bg-rose-500/12'
                      )}
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={entry.tool.enabled}
                          onChange={() => toggleToolEnabled(entry.serverId, entry.toolIdx)}
                          className="accent-emerald-500"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span
                            className={cn(
                              'font-semibold',
                              entry.isColliding
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-800 dark:text-zinc-200'
                            )}
                          >
                            {entry.routedName}
                          </span>
                          {entry.isColliding && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                              COLLISION
                            </span>
                          )}
                        </div>
                        {entry.tool.description && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-zinc-500">
                            {entry.tool.description}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        {entry.serverName}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => cycleToolAccess(entry.serverId, entry.toolIdx)}
                          title="Click to cycle: read-only → write → destructive"
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                            entry.tool.access === 'read-only' &&
                              'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
                            entry.tool.access === 'write' &&
                              'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
                            entry.tool.access === 'destructive' &&
                              'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          )}
                        >
                          {entry.tool.access === 'read-only' ? (
                            <Eye className="h-3 w-3" />
                          ) : entry.tool.access === 'destructive' ? (
                            <ShieldAlert className="h-3 w-3" />
                          ) : (
                            <Wrench className="h-3 w-3" />
                          )}
                          <span>{entry.tool.access}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PaneCard>
        </div>

        {/* Right: Routing Config Export */}
        <div className="lg:col-span-5">
          <PaneCard
            title="Gateway Routing Export"
            subtitle={exportFileMeta[exportFormat].filename}
            className="min-h-[440px]"
            actions={
              <>
                <select
                  aria-label="Export routing format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                  className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <option value="litellm">LiteLLM YAML</option>
                  <option value="fastmcp">FastMCP Python</option>
                  <option value="gateway-json">Gateway JSON</option>
                </select>
                <CopyButton
                  value={exportedConfig}
                  toastMessage={`Copied ${exportFileMeta[exportFormat].filename}`}
                />
                <DownloadButton
                  content={exportedConfig}
                  filename={exportFileMeta[exportFormat].filename}
                  mimeType={`${exportFileMeta[exportFormat].mime};charset=utf-8`}
                  label="Export"
                />
              </>
            }
          >
            <textarea
              readOnly
              value={exportedConfig}
              spellCheck={false}
              className="h-full min-h-[360px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
