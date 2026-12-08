import { useMemo, useState } from 'react';
import { load as loadYaml } from 'js-yaml';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertCircle,
  Bot,
  Flag,
  GitBranch,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';

type AgentRoleType = 'router' | 'agent' | 'tool' | 'human' | 'end';

interface SpecNode {
  id: string;
  label?: string;
  type?: AgentRoleType;
  model?: string;
  description?: string;
  tools?: string[];
  position?: { x: number; y: number };
}

interface SpecEdge {
  from: string;
  to: string;
  label?: string;
  animated?: boolean;
}

interface WorkflowSpec {
  name?: string;
  entry?: string;
  agents?: SpecNode[];
  nodes?: SpecNode[];
  handoffs?: SpecEdge[];
  edges?: SpecEdge[];
}

interface AgentFlowNodeData extends Record<string, unknown> {
  label: string;
  roleType: AgentRoleType;
  model?: string;
  description?: string;
  tools?: string[];
}

const PRESET_SPECS: Array<{ id: string; label: string; spec: string }> = [
  {
    id: 'support-swarm',
    label: 'Support Triage Swarm',
    spec: `name: Customer Support Triage Swarm
entry: triage_router

agents:
  - id: triage_router
    label: Triage Router
    type: router
    model: gemini-2.5-flash
    description: Classifies incoming tickets and routes to specialized agents.

  - id: billing_agent
    label: Billing Specialist
    type: agent
    model: claude-sonnet-4
    tools: [stripe_lookup, issue_refund]
    description: Handles invoices, subscriptions, and refund eligibility.

  - id: tech_agent
    label: Technical Debugger
    type: agent
    model: claude-sonnet-4
    tools: [docs_search, log_inspector]
    description: Troubleshoots API errors, SDK issues, and stack traces.

  - id: mcp_stripe
    label: Stripe MCP Server
    type: tool
    description: Read/write billing records via MCP gateway.

  - id: human_approval
    label: Human Approval Gate
    type: human
    description: Required for refunds above $250 or account deletion.

  - id: resolution
    label: Resolved & Logged
    type: end
    description: Sends final response and closes ticket.

handoffs:
  - from: triage_router
    to: billing_agent
    label: billing / refund
    animated: true
  - from: triage_router
    to: tech_agent
    label: bug / API error
    animated: true
  - from: billing_agent
    to: mcp_stripe
    label: lookup invoice
  - from: billing_agent
    to: human_approval
    label: refund > $250
    animated: true
  - from: human_approval
    to: resolution
    label: approved
  - from: billing_agent
    to: resolution
    label: standard reply
  - from: tech_agent
    to: resolution
    label: fix verified`,
  },
  {
    id: 'code-review',
    label: 'PR Code Review Pipeline',
    spec: `name: Autonomous PR Review Pipeline
entry: planner

agents:
  - id: planner
    label: Architecture Planner
    type: router
    model: claude-opus-4
    description: Breaks feature spec into file-scoped implementation tasks.

  - id: coder
    label: Implementation Agent
    type: agent
    model: claude-sonnet-4
    tools: [read_file, edit_file, run_tests]
    description: Edits source files and writes unit tests.

  - id: sec_auditor
    label: Security Auditor
    type: agent
    model: gemini-2.5-pro
    tools: [secret_scanner, sast_check]
    description: Scans diffs for auth bypasses, injections, and leaked secrets.

  - id: qa_runner
    label: CI & Browser Verifier
    type: tool
    description: Runs vitest, tsc, and headless UI smoke tests.

  - id: merge_ready
    label: PR Approved
    type: end
    description: Ready for maintainer merge.

handoffs:
  - from: planner
    to: coder
    label: implementation plan
    animated: true
  - from: coder
    to: sec_auditor
    label: diff ready
    animated: true
  - from: coder
    to: qa_runner
    label: run test suite
  - from: sec_auditor
    to: coder
    label: findings to fix
  - from: sec_auditor
    to: merge_ready
    label: zero criticals
  - from: qa_runner
    to: merge_ready
    label: checks pass`,
  },
  {
    id: 'json-research',
    label: 'Research Crew (JSON)',
    spec: JSON.stringify(
      {
        name: 'Parallel Research & Synthesis',
        entry: 'coordinator',
        agents: [
          { id: 'coordinator', label: 'Lead Coordinator', type: 'router', model: 'gpt-4.1' },
          { id: 'web_scout', label: 'Web Researcher', type: 'agent', model: 'gemini-2.5-flash', tools: ['search_web'] },
          { id: 'code_scout', label: 'Codebase Analyst', type: 'agent', model: 'claude-sonnet-4', tools: ['grep', 'read_file'] },
          { id: 'synthesizer', label: 'Report Synthesizer', type: 'agent', model: 'claude-opus-4' },
          { id: 'done', label: 'Published Brief', type: 'end' },
        ],
        handoffs: [
          { from: 'coordinator', to: 'web_scout', label: 'docs & benchmarks', animated: true },
          { from: 'coordinator', to: 'code_scout', label: 'repo audit', animated: true },
          { from: 'web_scout', to: 'synthesizer', label: 'citations' },
          { from: 'code_scout', to: 'synthesizer', label: 'code findings' },
          { from: 'synthesizer', to: 'done', label: 'final markdown' },
        ],
      },
      null,
      2
    ),
  },
];

const ROLE_STYLES: Record<
  AgentRoleType,
  { badge: string; border: string; icon: typeof Bot; label: string }
> = {
  router: {
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    border: 'border-violet-500/50',
    icon: GitBranch,
    label: 'Router',
  },
  agent: {
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/50',
    icon: Bot,
    label: 'Agent',
  },
  tool: {
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    border: 'border-sky-500/50',
    icon: Wrench,
    label: 'MCP Tool',
  },
  human: {
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    border: 'border-amber-500/50',
    icon: UserCheck,
    label: 'Human Gate',
  },
  end: {
    badge: 'bg-slate-200 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    border: 'border-slate-400/60 dark:border-zinc-600',
    icon: Flag,
    label: 'Terminal',
  },
};

function AgentNodeCard({ data, selected }: NodeProps<Node<AgentFlowNodeData>>) {
  const style = ROLE_STYLES[data.roleType] ?? ROLE_STYLES.agent;
  const Icon = style.icon;

  return (
    <div
      className={cn(
        'w-56 rounded-xl border-2 bg-white px-3.5 py-2.5 shadow-md transition-shadow dark:bg-zinc-900',
        style.border,
        selected && 'ring-2 ring-emerald-500/50'
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-emerald-500" />

      <div className="flex items-center justify-between gap-2">
        <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold', style.badge)}>
          <Icon className="h-3 w-3" />
          {style.label}
        </span>
        {data.model && (
          <span className="truncate font-mono text-[10px] text-slate-400 dark:text-zinc-500">
            {data.model}
          </span>
        )}
      </div>

      <p className="mt-1.5 truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">
        {data.label}
      </p>

      {data.tools && data.tools.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {data.tools.slice(0, 3).map((t) => (
            <span
              key={t}
              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] text-slate-600 dark:bg-zinc-800 dark:text-zinc-400"
            >
              {t}
            </span>
          ))}
          {data.tools.length > 3 && (
            <span className="font-mono text-[9px] text-slate-400">+{data.tools.length - 3}</span>
          )}
        </div>
      )}

      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-emerald-500" />
    </div>
  );
}

const NODE_TYPES = { agentNode: AgentNodeCard };

function computeLayeredLayout(
  specNodes: SpecNode[],
  specEdges: SpecEdge[],
  entryId?: string
): { nodes: Node<AgentFlowNodeData>[]; edges: Edge[]; mermaid: string } {
  const nodeMap = new Map<string, SpecNode>();
  for (const n of specNodes) {
    if (n.id) nodeMap.set(n.id, n);
  }
  // Auto-create nodes referenced in edges if missing from nodes list
  for (const e of specEdges) {
    if (e.from && !nodeMap.has(e.from)) nodeMap.set(e.from, { id: e.from, label: e.from });
    if (e.to && !nodeMap.has(e.to)) nodeMap.set(e.to, { id: e.to, label: e.to });
  }

  const allNodes = Array.from(nodeMap.values());
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of allNodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of specEdges) {
    if (!e.from || !e.to) continue;
    adj.get(e.from)?.push(e.to);
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  }

  // BFS depth assignment for clean left-to-right layered graph
  const depth = new Map<string, number>();
  const roots: string[] = [];
  if (entryId && nodeMap.has(entryId)) {
    roots.push(entryId);
  }
  for (const n of allNodes) {
    if ((inDegree.get(n.id) ?? 0) === 0 && !roots.includes(n.id)) {
      roots.push(n.id);
    }
  }
  if (roots.length === 0 && allNodes.length > 0) {
    roots.push(allNodes[0].id);
  }

  const queue: string[] = [];
  for (const r of roots) {
    depth.set(r, 0);
    queue.push(r);
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const d = depth.get(curr) ?? 0;
    for (const next of adj.get(curr) ?? []) {
      if (!depth.has(next)) {
        depth.set(next, d + 1);
        queue.push(next);
      }
    }
  }

  // Any disconnected nodes get placed in column 0
  for (const n of allNodes) {
    if (!depth.has(n.id)) depth.set(n.id, 0);
  }

  const columns = new Map<number, SpecNode[]>();
  for (const n of allNodes) {
    const col = depth.get(n.id) ?? 0;
    const list = columns.get(col) ?? [];
    list.push(n);
    columns.set(col, list);
  }

  const flowNodes: Node<AgentFlowNodeData>[] = [];
  const colSpacing = 290;
  const rowSpacing = 145;

  for (const [colIdx, colNodes] of columns.entries()) {
    const startY = -((colNodes.length - 1) * rowSpacing) / 2 + 180;
    colNodes.forEach((n, rowIdx) => {
      const roleType: AgentRoleType =
        n.type && n.type in ROLE_STYLES ? n.type : 'agent';
      flowNodes.push({
        id: n.id,
        type: 'agentNode',
        position: n.position ?? {
          x: colIdx * colSpacing + 40,
          y: startY + rowIdx * rowSpacing,
        },
        data: {
          label: n.label || n.id,
          roleType,
          model: n.model,
          description: n.description,
          tools: n.tools,
        },
      });
    });
  }

  const flowEdges: Edge[] = specEdges
    .filter((e) => e.from && e.to)
    .map((e, idx) => ({
      id: `edge-${idx}-${e.from}-${e.to}`,
      source: e.from,
      target: e.to,
      label: e.label,
      animated: Boolean(e.animated),
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
      style: { strokeWidth: 1.75 },
      labelStyle: { fontSize: 11, fontWeight: 500 },
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
    }));

  // Also emit equivalent Mermaid flowchart LR for docs
  const mermaidLines: string[] = ['flowchart LR'];
  for (const n of allNodes) {
    const safeId = n.id.replace(/[^a-zA-Z0-9_]/g, '_');
    const lbl = (n.label || n.id).replace(/"/g, "'");
    mermaidLines.push(`  ${safeId}["${lbl}"]`);
  }
  for (const e of specEdges) {
    if (!e.from || !e.to) continue;
    const f = e.from.replace(/[^a-zA-Z0-9_]/g, '_');
    const t = e.to.replace(/[^a-zA-Z0-9_]/g, '_');
    mermaidLines.push(e.label ? `  ${f} -->|"${e.label.replace(/"/g, "'")}"| ${t}` : `  ${f} --> ${t}`);
  }

  return { nodes: flowNodes, edges: flowEdges, mermaid: mermaidLines.join('\n') };
}

export default function AgentWorkflowVisualizer() {
  const [specText, setSpecText] = useState(PRESET_SPECS[0].spec);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const parsedGraph = useMemo(() => {
    try {
      const raw = loadYaml(specText) as WorkflowSpec | null;
      if (!raw || typeof raw !== 'object') {
        return { ok: false as const, error: 'Spec must be a YAML or JSON object.' };
      }
      const specNodes = Array.isArray(raw.agents)
        ? raw.agents
        : Array.isArray(raw.nodes)
          ? raw.nodes
          : [];
      const specEdges = Array.isArray(raw.handoffs)
        ? raw.handoffs
        : Array.isArray(raw.edges)
          ? raw.edges
          : [];

      if (specNodes.length === 0 && specEdges.length === 0) {
        return {
          ok: false as const,
          error: 'Define at least one item under "agents"/"nodes" or "handoffs"/"edges".',
        };
      }

      const layout = computeLayeredLayout(specNodes, specEdges, raw.entry);
      return {
        ok: true as const,
        name: raw.name || 'Multi-Agent Workflow',
        ...layout,
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Failed to parse YAML/JSON spec.',
      };
    }
  }, [specText]);

  const selectedNode = useMemo(() => {
    if (!parsedGraph.ok || !selectedNodeId) return null;
    return parsedGraph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [parsedGraph, selectedNodeId]);

  return (
    <div className="space-y-4">
      {/* Preset & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-medium text-slate-500 dark:text-zinc-400">Presets:</span>
          {PRESET_SPECS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSpecText(preset.spec);
                setSelectedNodeId(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {parsedGraph.ok && (
          <div className="flex items-center gap-2">
            <CopyButton
              value={parsedGraph.mermaid}
              label="Copy Mermaid"
              toastMessage="Copied Mermaid flowchart"
            />
            <DownloadButton
              content={parsedGraph.mermaid}
              filename="agent-workflow.mmd"
              label="Export .mmd"
            />
          </div>
        )}
      </div>

      {/* Main Grid: Spec Editor + Interactive React Flow Graph */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <PaneCard
            title="Routing Spec (YAML / JSON)"
            subtitle={parsedGraph.ok ? `${parsedGraph.nodes.length} nodes` : 'parse error'}
            className="h-[560px]"
          >
            <textarea
              value={specText}
              onChange={(e) => setSpecText(e.target.value)}
              spellCheck={false}
              placeholder="Paste a YAML or JSON multi-agent routing spec with agents & handoffs..."
              className="h-full w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>

        <div className="lg:col-span-8">
          <PaneCard
            title={parsedGraph.ok ? parsedGraph.name : 'Workflow Graph'}
            subtitle={
              parsedGraph.ok ? `${parsedGraph.edges.length} handoff edges` : undefined
            }
            className="h-[560px]"
          >
            {!parsedGraph.ok ? (
              <div className="flex items-start gap-2 p-5 font-mono text-xs text-rose-500">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{parsedGraph.error}</span>
              </div>
            ) : (
              <div className="relative h-full w-full">
                <ReactFlow
                  key={`${parsedGraph.nodes.length}-${parsedGraph.edges.length}-${parsedGraph.name}`}
                  nodes={parsedGraph.nodes}
                  edges={parsedGraph.edges}
                  nodeTypes={NODE_TYPES}
                  onNodeClick={(_, node) => setSelectedNodeId(node.id)}
                  onPaneClick={() => setSelectedNodeId(null)}
                  fitView
                  fitViewOptions={{ padding: 0.2 }}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background gap={18} size={1} />
                  <Controls />
                  <MiniMap
                    pannable
                    zoomable
                    className="!rounded-lg !border !border-slate-200 dark:!border-zinc-800 dark:!bg-zinc-900"
                  />
                </ReactFlow>

                {/* Node Detail Overlay */}
                {selectedNode && (
                  <div className="absolute right-3 bottom-3 z-10 w-72 rounded-xl border border-slate-200 bg-white/95 p-3.5 text-xs shadow-lg backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-900/95">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-zinc-100">
                        {selectedNode.data.label}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-emerald-600 dark:text-emerald-400">
                        {selectedNode.data.roleType}
                      </span>
                    </div>
                    {selectedNode.data.model && (
                      <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        Model: {selectedNode.data.model}
                      </p>
                    )}
                    {selectedNode.data.description && (
                      <p className="mt-1.5 text-slate-600 dark:text-zinc-300">
                        {selectedNode.data.description}
                      </p>
                    )}
                    {selectedNode.data.tools && selectedNode.data.tools.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2 dark:border-zinc-800">
                        {selectedNode.data.tools.map((tool) => (
                          <span
                            key={tool}
                            className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                          >
                            {tool}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
