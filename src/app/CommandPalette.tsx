import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CornerDownLeft,
  Home,
  Moon,
  PanelLeft,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { fuzzyMatch } from '@/lib/fuzzy';
import { CATEGORY_MAP, searchTools } from '@/registry/tools';
import type { ToolMetadata } from '@/registry/types';
import { useAppStore } from '@/store/useAppStore';

interface PaletteActionItem {
  kind: 'action';
  id: string;
  label: string;
  description: string;
  icon: typeof Home;
  shortcut?: string;
  indices: number[];
  run: () => void;
}

interface PaletteToolItem {
  kind: 'tool';
  id: string;
  tool: ToolMetadata;
  indices: number[];
}

type PaletteItem = PaletteToolItem | PaletteActionItem;

function HighlightedText({ text, indices }: { text: string; indices: number[] }) {
  if (!indices.length) return <>{text}</>;
  const indexSet = new Set(indices);
  return (
    <>
      {text.split('').map((ch, idx) =>
        indexSet.has(idx) ? (
          <mark
            key={idx}
            className="rounded-xs bg-emerald-500/20 px-0 text-emerald-700 dark:bg-emerald-400/25 dark:text-emerald-300"
          >
            {ch}
          </mark>
        ) : (
          <span key={idx}>{ch}</span>
        )
      )}
    </>
  );
}

export function CommandPalette() {
  const navigate = useNavigate();
  const isOpen = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const toggleOpen = useAppStore((s) => s.toggleCommandPalette);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useAppStore((s) => s.toggleSidebarCollapsed);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleOpen();
      } else if (e.key === 'Escape' && useAppStore.getState().commandPaletteOpen) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleOpen, setOpen]);

  // Reset search and focus input on open
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const matchedTools: PaletteToolItem[] = searchTools(query).map((match) => ({
      kind: 'tool',
      id: `tool:${match.tool.id}`,
      tool: match.tool,
      indices: match.nameIndices,
    }));

    const baseActions: Omit<PaletteActionItem, 'indices'>[] = [
      {
        kind: 'action',
        id: 'action:home',
        label: 'Go to Home Overview',
        description: 'View workspace dashboard and roadmap phases',
        icon: Home,
        run: () => navigate('/'),
      },
      {
        kind: 'action',
        id: 'action:theme',
        label: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        description: 'Toggle application color theme (stored locally)',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => toggleTheme(),
      },
      {
        kind: 'action',
        id: 'action:sidebar',
        label: sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar',
        description: 'Toggle navigation sidebar width',
        icon: PanelLeft,
        run: () => toggleSidebarCollapsed(),
      },
    ];

    const matchedActions: PaletteActionItem[] = [];
    for (const action of baseActions) {
      if (!query.trim()) {
        matchedActions.push({ ...action, indices: [] });
      } else {
        const labelMatch = fuzzyMatch(query, action.label);
        const descMatch = fuzzyMatch(query, action.description);
        if (labelMatch.matched || descMatch.matched) {
          matchedActions.push({
            ...action,
            indices: labelMatch.matched ? labelMatch.indices : [],
          });
        }
      }
    }

    return [...matchedTools, ...matchedActions];
  }, [query, navigate, theme, toggleTheme, sidebarCollapsed, toggleSidebarCollapsed]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  if (!isOpen) return null;

  const executeItem = (item: PaletteItem) => {
    setOpen(false);
    if (item.kind === 'tool') {
      navigate(`/tool/${item.tool.id}`);
    } else {
      item.run();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active = items[selectedIndex];
      if (active) executeItem(active);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 px-4 pt-[12vh] backdrop-blur-xs dark:bg-black/70"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search tools by name, category, or keyword..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 sm:inline-block dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Sparkles className="mb-2 h-5 w-5 text-slate-300 dark:text-zinc-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-zinc-300">
                No matching tools or commands
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-zinc-500">
                Try searching for &ldquo;primitives&rdquo;, &ldquo;dropzone&rdquo;, &ldquo;theme&rdquo;, or &ldquo;home&rdquo;.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {items.map((item, idx) => {
                const active = idx === selectedIndex;
                if (item.kind === 'tool') {
                  const Icon = item.tool.icon;
                  const cat = CATEGORY_MAP[item.tool.category];
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                        active
                          ? 'bg-slate-100 text-slate-900 dark:bg-zinc-800/90 dark:text-zinc-50'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800/50'
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                          active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            <HighlightedText text={item.tool.name} indices={item.indices} />
                          </span>
                          <span className="shrink-0 rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-zinc-700/70 dark:text-zinc-300">
                            {cat?.shortLabel ?? item.tool.category}
                          </span>
                        </div>
                        <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                          {item.tool.description}
                        </p>
                      </div>
                      {active && (
                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
                      )}
                    </button>
                  );
                }

                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                      active
                        ? 'bg-slate-100 text-slate-900 dark:bg-zinc-800/90 dark:text-zinc-50'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800/50'
                    )}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          <HighlightedText text={item.label} indices={item.indices} />
                        </span>
                        <span className="shrink-0 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
                          Action
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                        {item.description}
                      </p>
                    </div>
                    {active && (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-800">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-800">
                ↵
              </kbd>
              Select
            </span>
          </div>
          <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
            Local Registry Search
          </span>
        </div>
      </div>
    </div>
  );
}
