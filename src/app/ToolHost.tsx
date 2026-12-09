import {
  Component,
  Suspense,
  lazy,
  useEffect,
  useMemo,
  type ComponentType,
  type ErrorInfo,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Pin,
  PinOff,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { SITE_SEO, getToolSeo, useDocumentSeo } from '@/registry/seo';
import { CATEGORY_MAP, getToolById } from '@/registry/tools';
import { useAppStore } from '@/store/useAppStore';

// Cache lazy wrappers by tool ID so dynamic imports are not recreated across renders
const lazyToolCache = new Map<string, LazyExoticComponent<ComponentType>>();

function getLazyToolComponent(
  id: string,
  loader: () => Promise<{ default: ComponentType }>
): LazyExoticComponent<ComponentType> {
  const existing = lazyToolCache.get(id);
  if (existing) return existing;
  const created = lazy(loader);
  lazyToolCache.set(id, created);
  return created;
}

interface ErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ToolErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ToolHost] Tool render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-10 max-w-lg rounded-2xl border border-rose-500/30 bg-white p-6 text-center shadow-sm dark:bg-zinc-900">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Tool failed to load or crashed
          </h2>
          <p className="mt-1.5 font-mono text-xs text-slate-500 dark:text-zinc-400">
            {this.state.error?.message || 'Unexpected runtime error inside tool module.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Overview
            </Link>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function ToolLoadingFallback({ name }: { name: string }) {
  return (
    <div className="space-y-4 py-6">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
        <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
        <span>Loading {name} module locally...</span>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-100/80 dark:border-zinc-800 dark:bg-zinc-900/60" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-100/80 dark:border-zinc-800 dark:bg-zinc-900/60" />
      </div>
    </div>
  );
}

export function ToolHost() {
  const { toolId } = useParams<{ toolId: string }>();
  const pinnedToolIds = useAppStore((s) => s.pinnedToolIds);
  const togglePinnedTool = useAppStore((s) => s.togglePinnedTool);
  const recordRecentTool = useAppStore((s) => s.recordRecentTool);

  const tool = toolId ? getToolById(toolId) : undefined;
  const seo = tool ? getToolSeo(tool.id) : undefined;
  const categoryForSeo = tool ? CATEGORY_MAP[tool.category] : undefined;

  const toolJsonLd = useMemo(() => {
    if (!tool) return undefined;
    const toolUrl = `${SITE_SEO.baseUrl}/tool/${tool.id}`;
    const graph: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: tool.name,
        url: toolUrl,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Any (Web Browser / Offline PWA)',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        description: seo?.metaDescription ?? tool.description,
        featureList: seo?.useCases ?? [],
        publisher: {
          '@type': 'Organization',
          name: SITE_SEO.name,
          url: SITE_SEO.baseUrl,
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'LocalForge', item: `${SITE_SEO.baseUrl}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: categoryForSeo?.label ?? tool.category,
            item: `${SITE_SEO.baseUrl}/`,
          },
          { '@type': 'ListItem', position: 3, name: tool.name, item: toolUrl },
        ],
      },
    ];

    if (seo?.faq && seo.faq.length > 0) {
      graph.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: seo.faq.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      });
    }
    return graph;
  }, [tool, seo, categoryForSeo]);

  useDocumentSeo({
    title: seo?.seoTitle ?? (tool ? `${tool.name} — Free Local Tool | LocalForge` : 'Tool Not Found | LocalForge'),
    description: seo?.metaDescription ?? tool?.description ?? SITE_SEO.description,
    canonicalPath: tool ? `/tool/${tool.id}` : '/',
    jsonLd: toolJsonLd,
  });

  useEffect(() => {
    if (tool) {
      recordRecentTool(tool.id);
    }
  }, [tool, recordRecentTool]);

  const LazyTool = useMemo(() => {
    if (!tool) return null;
    return getLazyToolComponent(tool.id, tool.component);
  }, [tool]);

  if (!tool || !LazyTool) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/70">
        <p className="font-mono text-xs uppercase tracking-widest text-slate-400 dark:text-zinc-500">
          404 — Registry Lookup
        </p>
        <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Tool not found
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-zinc-400">
          No tool registered with ID <code className="font-mono">{toolId ?? '(empty)'}</code>.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Return to Overview
        </Link>
      </div>
    );
  }

  const Icon = tool.icon;
  const category = CATEGORY_MAP[tool.category];
  const isPinned = pinnedToolIds.includes(tool.id);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      {/* Tool Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-zinc-800/90">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-emerald-600 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-emerald-400">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                {tool.name}
              </h1>
              {category && (
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {category.shortLabel}
                </span>
              )}
              {tool.badge && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {tool.badge}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{tool.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            title="Inputs in this tool stay in volatile browser RAM and are never sent to any server."
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 sm:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
          >
            <Cpu className="h-3.5 w-3.5 text-emerald-500" />
            <span>Volatile RAM</span>
          </div>
          <button
            type="button"
            onClick={() => togglePinnedTool(tool.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
              isPinned
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
            )}
          >
            {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            <span>{isPinned ? 'Pinned' : 'Pin'}</span>
          </button>
        </div>
      </div>

      {/* Lazy-Loaded Tool Body with Error & Suspense Boundaries */}
      <ToolErrorBoundary resetKey={tool.id}>
        <Suspense fallback={<ToolLoadingFallback name={tool.name} />}>
          <LazyTool />
        </Suspense>
      </ToolErrorBoundary>

      {/* Crawl-friendly & User-helpful About / Use Cases / FAQ Section */}
      {seo && (
        <section
          aria-label={`About ${tool.name}`}
          className="mt-4 rounded-2xl border border-slate-200/90 bg-white/80 p-5 dark:border-zinc-800/80 dark:bg-zinc-900/50"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-6">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                About {tool.name}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                {seo.summary}
              </p>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Common Use Cases
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-zinc-300">
                  {seo.useCases.map((uc) => (
                    <li key={uc} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>{uc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-6">
              <div className="flex items-center gap-1.5">
                <HelpCircle className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Frequently Asked Questions
                </h2>
              </div>
              <dl className="space-y-3">
                {seo.faq.map((item) => (
                  <div
                    key={item.q}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60"
                  >
                    <dt className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                      {item.q}
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {item.a}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
