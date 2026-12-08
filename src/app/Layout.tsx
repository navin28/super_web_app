import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Home,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
  WifiOff,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { CATEGORIES, CATEGORY_MAP, getToolById, getToolsByCategory } from '@/registry/tools';
import type { ToolCategory } from '@/registry/types';
import { useAppStore } from '@/store/useAppStore';
import { CommandPalette } from './CommandPalette';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function Layout() {
  const location = useLocation();
  const { toolId } = useParams<{ toolId: string }>();
  const { info } = useToast();

  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useAppStore((s) => s.toggleSidebarCollapsed);
  const mobileSidebarOpen = useAppStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useAppStore((s) => s.setMobileSidebarOpen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const pinnedToolIds = useAppStore((s) => s.pinnedToolIds);

  const [privacyPopoverOpen, setPrivacyPopoverOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const privacyPopoverRef = useRef<HTMLDivElement | null>(null);

  // Register PWA Service Worker for offline shell + CacheFirst lazy modules
  useEffect(() => {
    registerSW({
      immediate: true,
      onOfflineReady() {
        info('Offline mode ready', 'LocalForge app shell is cached for offline use.');
      },
    });
  }, [info]);

  // Listen for PWA install prompt & online/offline status
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') setInstallPrompt(null);
  };

  const [expandedCategories, setExpandedCategories] = useState<Record<ToolCategory, boolean>>({
    'vibe-coding': true,
    'mcp-agents': true,
    'data-docs': true,
    'dev-utils': true,
    'frontend-media': true,
    foundation: true,
  });

  // Sync dark/light class with <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname, setMobileSidebarOpen]);

  // Close privacy popover on outside click
  useEffect(() => {
    if (!privacyPopoverOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        privacyPopoverRef.current &&
        !privacyPopoverRef.current.contains(e.target as Node | null)
      ) {
        setPrivacyPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [privacyPopoverOpen]);

  const activeTool = toolId ? getToolById(toolId) : undefined;
  const activeCategory = activeTool ? CATEGORY_MAP[activeTool.category] : undefined;
  const pinnedTools = pinnedToolIds
    .map((id) => getToolById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const toggleCategory = (catId: ToolCategory) => {
    setExpandedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const renderSidebarContent = (compact: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-slate-200 px-3 dark:border-zinc-800/90',
          compact ? 'justify-center' : 'justify-between'
        )}
      >
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2.5 text-slate-900 dark:text-zinc-100"
          title="LocalForge Overview"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-zinc-950">
            <Terminal className="h-4 w-4" />
          </div>
          {!compact && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-none tracking-tight">LocalForge</p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                Zero-Backend Suite
              </p>
            </div>
          )}
        </Link>

        {!compact && (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 md:inline-flex dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Body */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
        {/* Overview link */}
        <div>
          <Link
            to="/"
            title="Overview"
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
              compact && 'justify-center px-2',
              location.pathname === '/'
                ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100'
            )}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!compact && <span>Overview</span>}
          </Link>
        </div>

        {/* Pinned Tools */}
        {pinnedTools.length > 0 && (
          <div>
            {!compact && (
              <div className="mb-1.5 flex items-center gap-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                <Pin className="h-3 w-3" />
                <span>Pinned</span>
              </div>
            )}
            <div className="space-y-0.5">
              {pinnedTools.map((tool) => {
                const Icon = tool.icon;
                const isActive = toolId === tool.id;
                return (
                  <Link
                    key={tool.id}
                    to={`/tool/${tool.id}`}
                    title={tool.name}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                      compact && 'justify-center px-2 py-2',
                      isActive
                        ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!compact && <span className="truncate">{tool.name}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Categorized Tool Groups */}
        <div className="space-y-1.5">
          {!compact && (
            <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Categories
            </div>
          )}

          {CATEGORIES.map((category) => {
            const CatIcon = category.icon;
            const catTools = getToolsByCategory(category.id);
            const isExpanded = expandedCategories[category.id];

            if (compact) {
              return (
                <div key={category.id} className="space-y-0.5">
                  {catTools.length > 0 ? (
                    catTools.map((tool) => {
                      const ToolIcon = tool.icon;
                      const isActive = toolId === tool.id;
                      return (
                        <Link
                          key={tool.id}
                          to={`/tool/${tool.id}`}
                          title={`${tool.name} (${category.shortLabel})`}
                          className={cn(
                            'flex items-center justify-center rounded-lg p-2 transition-colors',
                            isActive
                              ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                          )}
                        >
                          <ToolIcon className="h-4 w-4" />
                        </Link>
                      );
                    })
                  ) : (
                    <div
                      title={`${category.label} (${category.phase})`}
                      className="flex items-center justify-center rounded-lg p-2 text-slate-300 dark:text-zinc-700"
                    >
                      <CatIcon className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={category.id}>
                <button
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <CatIcon className={cn('h-3.5 w-3.5 shrink-0', category.accentClass)} />
                    <span className="truncate">{category.shortLabel}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                      {catTools.length > 0 ? catTools.length : category.phase}
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="h-3 w-3 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-slate-400" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="mt-0.5 ml-3 border-l border-slate-200 pl-2.5 dark:border-zinc-800">
                    {catTools.length === 0 ? (
                      <p className="px-2 py-1.5 text-[11px] italic text-slate-400 dark:text-zinc-500">
                        Scheduled for {category.phase}
                      </p>
                    ) : (
                      <div className="space-y-0.5 py-0.5">
                        {catTools.map((tool) => {
                          const ToolIcon = tool.icon;
                          const isActive = toolId === tool.id;
                          return (
                            <Link
                              key={tool.id}
                              to={`/tool/${tool.id}`}
                              className={cn(
                                'flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors',
                                isActive
                                  ? 'bg-emerald-500/10 font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100'
                              )}
                            >
                              <ToolIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{tool.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      {/* Sidebar Footer */}
      <div className="shrink-0 border-t border-slate-200 p-2.5 dark:border-zinc-800/90">
        {compact ? (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="flex w-full items-center justify-center rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : (
          <div className="flex items-center justify-between rounded-lg bg-slate-100/80 px-2.5 py-2 text-[11px] text-slate-500 dark:bg-zinc-900 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <Lock className="h-3 w-3" />
              <span>Offline-Ready SPA</span>
            </span>
            <span className="font-mono text-[10px]">v0.1</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 md:block dark:border-zinc-800/90 dark:bg-zinc-950',
          sidebarCollapsed ? 'w-16' : 'w-64'
        )}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 z-20 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-zinc-800/90 dark:bg-zinc-950/90">
          {/* Left: Mobile menu + Breadcrumb */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 text-xs">
              <Link
                to="/"
                className="font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Home
              </Link>
              {activeTool && (
                <>
                  <span className="text-slate-300 dark:text-zinc-700">/</span>
                  <span className="hidden text-slate-400 sm:inline dark:text-zinc-500">
                    {activeCategory?.shortLabel}
                  </span>
                  <span className="hidden text-slate-300 sm:inline dark:text-zinc-700">/</span>
                  <span className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                    {activeTool.name}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Center / Right Controls */}
          <div className="flex items-center gap-2">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search tools...</span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                ⌘K
              </kbd>
            </button>

            {/* Visible Privacy Indicator */}
            <div ref={privacyPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setPrivacyPopoverOpen((o) => !o)}
                aria-expanded={privacyPopoverOpen}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">
                  100% Local — Zero Data Leaves Your Browser
                </span>
                <span className="xl:hidden">100% Local</span>
              </button>

              {privacyPopoverOpen && (
                <div className="absolute top-10 right-0 z-30 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    <p className="text-xs font-semibold">Zero-Backend Privacy Guarantee</p>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    All parsing, hashing, diffs, SQL queries, and conversions execute strictly in
                    your browser&apos;s RAM, Web Workers, or WebAssembly.
                  </p>
                  <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <li>• Zero server uploads or analytics beacons</li>
                    <li>• Sensitive tool inputs remain volatile in RAM</li>
                    <li>• Only theme, sidebar state &amp; pinned tool IDs save locally</li>
                  </ul>
                </div>
              )}
            </div>

            {/* Offline Indicator */}
            {isOffline && (
              <span
                title="Running offline from local PWA cache"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-700 dark:text-amber-300"
              >
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            {/* Installable PWA Button (shown when browser supports install) */}
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                title="Install LocalForge as an offline desktop/mobile app"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-400"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Install App</span>
              </button>
            )}

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable Content Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Global Command Palette */}
      <CommandPalette />
    </div>
  );
}
