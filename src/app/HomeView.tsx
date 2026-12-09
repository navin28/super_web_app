import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Command,
  Cpu,
  ExternalLink,
  Layers,
  Pin,
  ServerOff,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { SITE_SEO, useDocumentSeo } from '@/registry/seo';
import { CATEGORIES, CATEGORY_MAP, TOOLS } from '@/registry/tools';
import { useAppStore } from '@/store/useAppStore';

export function HomeView() {
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const pinnedToolIds = useAppStore((s) => s.pinnedToolIds);
  const togglePinnedTool = useAppStore((s) => s.togglePinnedTool);

  const homeJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: `${SITE_SEO.name} — ${SITE_SEO.tagline}`,
      url: `${SITE_SEO.baseUrl}/`,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any (Web Browser / Offline PWA)',
      isAccessibleForFree: true,
      description: SITE_SEO.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    }),
    []
  );

  useDocumentSeo({
    title: `${SITE_SEO.name} — 28 Free 100% Local Developer, Vibe-Coding & MCP Tools`,
    description: SITE_SEO.description,
    canonicalPath: '/',
    jsonLd: homeJsonLd,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl dark:bg-emerald-500/15" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>100% Client-Side • Zero Backend • {TOOLS.length} Local Tools</span>
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-50">
              LocalForge Developer Super-App
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              A fast, privacy-first suite of vibe-coding, MCP routing, document conversion, and
              developer utilities. Every tool runs strictly in browser RAM, Web Workers, or
              WebAssembly — zero servers, zero uploads, zero telemetry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-slate-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              <Command className="h-4 w-4" />
              <span>Open Command Palette</span>
              <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] dark:bg-black/15">
                ⌘K
              </kbd>
            </button>
            <Link
              to="/tool/folder-to-prompt"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <span>Launch Flattener</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Core Architecture Pillars */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-3 dark:border-zinc-800">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ServerOff className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                Zero Backend Storage
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Sensitive inputs remain in volatile RAM; only theme &amp; pins are persisted.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                Lazy-Loaded Tool Registry
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Dynamic <code className="font-mono text-[11px]">import()</code> keeps initial boot
                lean; heavy WASM loads on demand.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                Keyboard-First Workflow
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Press <kbd className="font-mono text-[11px]">⌘K</kbd> /{' '}
                <kbd className="font-mono text-[11px]">Ctrl+K</kbd> anywhere to fuzzy-jump across
                tools.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Active Registered Tools */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Registered Tools
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Loaded dynamically from <code className="font-mono">src/registry/tools.ts</code>
            </p>
          </div>
          <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-mono text-xs text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
            {TOOLS.length} active
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const cat = CATEGORY_MAP[tool.category];
            const isPinned = pinnedToolIds.includes(tool.id);

            return (
              <div
                key={tool.id}
                className="group relative flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-emerald-500/40 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-emerald-500/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-emerald-400">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <button
                      type="button"
                      onClick={() => togglePinnedTool(tool.id)}
                      title={isPinned ? 'Unpin tool' : 'Pin tool to sidebar'}
                      className={cn(
                        'rounded-lg p-1.5 transition-colors',
                        isPinned
                          ? 'text-amber-500 hover:bg-amber-500/10'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-300'
                      )}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Link
                    to={`/tool/${tool.id}`}
                    className="mt-3 block text-sm font-semibold text-slate-900 group-hover:text-emerald-600 dark:text-zinc-100 dark:group-hover:text-emerald-400"
                  >
                    {tool.name}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-zinc-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    {cat?.shortLabel}
                  </span>
                  <Link
                    to={`/tool/${tool.id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Phased Roadmap Architecture */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Suite Categories &amp; Phased Roadmap
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Each module plugs directly into the central ToolRegistry as phases are implemented.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.filter((c) => c.id !== 'foundation').map((cat) => {
            const Icon = cat.icon;
            const count = TOOLS.filter((t) => t.category === cat.id).length;
            return (
              <div
                key={cat.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-zinc-800/80 dark:bg-zinc-900/40"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className={cn('h-4 w-4', cat.accentClass)} />
                      <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                        {cat.label}
                      </h3>
                    </div>
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                      {cat.phase}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                    {cat.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                  <Cpu className="h-3 w-3" />
                  <span>{count > 0 ? `${count} tool(s) ready` : 'Ready for implementation'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Agent & Machine-Readable Discovery Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/80 px-5 py-4 text-xs text-slate-500 dark:border-zinc-800/80 dark:bg-zinc-900/40 dark:text-zinc-400">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-emerald-500" />
          <span>
            <strong className="text-slate-700 dark:text-zinc-200">Built for Humans &amp; AI Agents:</strong>{' '}
            Discover all {TOOLS.length} local tools via machine-readable endpoints.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <a
            href="/llms.txt"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400"
          >
            /llms.txt <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/llms-full.txt"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400"
          >
            /llms-full.txt <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/tools.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400"
          >
            /tools.json <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-slate-500 hover:underline dark:text-zinc-400"
          >
            /sitemap.xml <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </footer>
    </div>
  );
}
