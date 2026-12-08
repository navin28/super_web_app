import { useEffect, useMemo, useState } from 'react';
import { transform } from 'sucrase';
import {
  AlertCircle,
  Code2,
  Monitor,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Tablet,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard, SplitPane } from '@/components/ui';
import { cn } from '@/lib/cn';

type SnippetMode = 'html' | 'react';
type ViewportSize = 'mobile' | 'tablet' | 'desktop';

const SAMPLE_HTML_SNIPPET = `<div class="min-h-screen flex items-center justify-center p-6 bg-slate-950 text-slate-100">
  <div class="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-slate-900 p-6 shadow-xl">
    <div class="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
      100% Local Preview
    </div>
    <h1 class="mt-4 text-2xl font-bold tracking-tight text-white">
      Zero-Backend Launch Card
    </h1>
    <p class="mt-2 text-sm text-slate-400 leading-relaxed">
      Paste any AI-generated HTML + Tailwind snippet to inspect responsive breakpoints inside a sandboxed iframe.
    </p>
    <div class="mt-6 flex items-center gap-3">
      <button
        onclick="document.getElementById('status').textContent = 'Deployed locally at ' + new Date().toLocaleTimeString()"
        class="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
      >
        Test Interaction
      </button>
      <span id="status" class="text-xs font-mono text-emerald-400">Ready</span>
    </div>
  </div>
</div>`;

const SAMPLE_REACT_SNIPPET = `function App() {
  const [count, setCount] = useState(3);
  const [filter, setFilter] = useState('');
  const items = ['Folder Flattener', 'DuckDB SQL Explorer', 'JWT Verifier', 'SVG Optimizer'];
  const visible = items.filter((item) => item.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-white">Interactive React Preview</h1>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-mono text-emerald-400">
            Count: {count}
          </span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setCount((c) => c + 1)}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            + Increment
          </button>
          <button
            onClick={() => setCount(0)}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
          >
            Reset
          </button>
        </div>

        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter local tools..."
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        />

        <ul className="space-y-1.5">
          {visible.map((name) => (
            <li
              key={name}
              className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs font-mono text-emerald-300"
            >
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}`;

/**
 * Collects already-bundled local app CSS rules (including Tailwind v4 classes)
 * so sandboxed previews render styled offline with zero external CDN requests.
 */
function collectLocalStyles(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules).map((r) => r.cssText);
      chunks.push(rules.join('\n'));
    } catch {
      // Skip restricted stylesheets if any
    }
  }
  return chunks.join('\n');
}

// Lightweight zero-dependency React-compatible JSX + Hooks micro-runtime injected strictly into iframe srcDoc
const MINI_REACT_RUNTIME = `
const Fragment = Symbol('Fragment');
let _rootComponent = null;
let _rootContainer = null;
let _hooks = [];
let _hookIndex = 0;

function h(type, props, ...children) {
  return {
    type,
    props: {
      ...(props || {}),
      children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true),
    },
  };
}

function useState(initial) {
  const idx = _hookIndex++;
  if (_hooks[idx] === undefined) {
    _hooks[idx] = typeof initial === 'function' ? initial() : initial;
  }
  const setState = (next) => {
    const val = typeof next === 'function' ? next(_hooks[idx]) : next;
    if (!Object.is(_hooks[idx], val)) {
      _hooks[idx] = val;
      _renderRoot();
    }
  };
  return [_hooks[idx], setState];
}

function useRef(initial) {
  const idx = _hookIndex++;
  if (_hooks[idx] === undefined) _hooks[idx] = { current: initial };
  return _hooks[idx];
}

function useMemo(factory, deps) {
  const idx = _hookIndex++;
  const prev = _hooks[idx];
  const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
  if (changed) _hooks[idx] = { value: factory(), deps };
  return _hooks[idx].value;
}

function useCallback(fn, deps) {
  return useMemo(() => fn, deps);
}

function useEffect(effect, deps) {
  const idx = _hookIndex++;
  const prev = _hooks[idx];
  const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
  if (changed) {
    if (prev && typeof prev.cleanup === 'function') prev.cleanup();
    const cleanup = effect();
    _hooks[idx] = { deps, cleanup };
  }
}

const React = { createElement: h, Fragment, useState, useEffect, useMemo, useCallback, useRef };

function _createDom(vnode) {
  if (typeof vnode === 'string' || typeof vnode === 'number') {
    return document.createTextNode(String(vnode));
  }
  if (!vnode || typeof vnode !== 'object') {
    return document.createTextNode('');
  }
  if (vnode.type === Fragment) {
    const frag = document.createDocumentFragment();
    (vnode.props.children || []).forEach((c) => frag.appendChild(_createDom(c)));
    return frag;
  }
  if (typeof vnode.type === 'function') {
    return _createDom(vnode.type(vnode.props || {}));
  }
  const el = document.createElement(vnode.type);
  const props = vnode.props || {};
  for (const [key, val] of Object.entries(props)) {
    if (key === 'children' || key === 'key' || val === undefined || val === null) continue;
    if (key === 'className') el.setAttribute('class', val);
    else if (key === 'htmlFor') el.setAttribute('for', val);
    else if (key === 'style' && typeof val === 'object') Object.assign(el.style, val);
    else if (key === 'onChange' && (vnode.type === 'input' || vnode.type === 'textarea')) {
      el.addEventListener('input', val);
    } else if (key.startsWith('on') && typeof val === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key === 'value' || key === 'checked' || key === 'disabled') {
      el[key] = val;
    } else if (typeof val === 'boolean') {
      if (val) el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(val));
    }
  }
  (props.children || []).forEach((c) => el.appendChild(_createDom(c)));
  return el;
}

function _renderRoot() {
  if (!_rootComponent || !_rootContainer) return;
  const activeTag = document.activeElement?.tagName;
  const activeIdx = activeTag === 'INPUT' || activeTag === 'TEXTAREA'
    ? Array.from(document.querySelectorAll(activeTag)).indexOf(document.activeElement)
    : -1;
  const selStart = document.activeElement?.selectionStart;

  _hookIndex = 0;
  _rootContainer.innerHTML = '';
  _rootContainer.appendChild(_createDom(h(_rootComponent, {})));

  if (activeIdx >= 0 && activeTag) {
    const restored = document.querySelectorAll(activeTag)[activeIdx];
    if (restored) {
      restored.focus();
      if (typeof selStart === 'number' && restored.setSelectionRange) {
        try { restored.setSelectionRange(selStart, selStart); } catch {}
      }
    }
  }
}

function _mount(Component) {
  _rootComponent = Component;
  _rootContainer = document.getElementById('app');
  _hooks = [];
  _renderRoot();
}
`;

const VIEWPORT_WIDTHS: Record<ViewportSize, string> = {
  mobile: '375px',
  tablet: '768px',
  desktop: '100%',
};

export default function UiSnippetPreviewer() {
  const [mode, setMode] = useState<SnippetMode>('html');
  const [code, setCode] = useState(SAMPLE_HTML_SNIPPET);
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [iframeDark, setIframeDark] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeError, setRuntimeError] = useState('');

  const localCss = useMemo(() => collectLocalStyles(), []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && e.data.type === 'LF_PREVIEW_ERROR') {
        setRuntimeError(String(e.data.message || 'Runtime error in preview'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const compiled = useMemo(() => {
    setRuntimeError('');
    const errorBridge = `<script>
      window.onerror = function(msg) {
        parent.postMessage({ type: 'LF_PREVIEW_ERROR', message: String(msg) }, '*');
      };
    </script>`;

    const baseHead = `<!doctype html>
<html class="${iframeDark ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${localCss}</style>
  <style>body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; }</style>
  ${errorBridge}
</head>`;

    if (mode === 'html') {
      return {
        ok: true as const,
        srcDoc: `${baseHead}<body>${code}</body></html>`,
        error: '',
      };
    }

    try {
      // Strip top-level ES imports/exports so pasted single-file AI React snippets work out of the box
      const sanitizedSource = code
        .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/export\s+default\s+function\s+/g, 'function ')
        .replace(/export\s+default\s+/g, 'const App = ')
        .replace(/export\s+(const|function|class)\s+/g, '$1 ');

      const transformed = transform(sanitizedSource, {
        transforms: ['jsx', 'typescript'],
        jsxPragma: 'h',
        jsxFragmentPragma: 'Fragment',
      }).code;

      const scriptBody = `
${MINI_REACT_RUNTIME}
try {
  ${transformed}
  const __Entry = typeof App !== 'undefined' ? App : (typeof Component !== 'undefined' ? Component : null);
  if (!__Entry) {
    throw new Error('Define a function App() { ... } or export default function ... component.');
  }
  _mount(__Entry);
} catch (err) {
  parent.postMessage({ type: 'LF_PREVIEW_ERROR', message: err && err.message ? err.message : String(err) }, '*');
  document.getElementById('app').innerHTML = '<pre style="padding:16px;color:#fb7185;font-family:monospace;font-size:12px;">' + (err && err.message ? err.message : String(err)) + '</pre>';
}
`;

      return {
        ok: true as const,
        srcDoc: `${baseHead}<body><div id="app"></div><script>${scriptBody.replace(/<\/script>/gi, '<\\/script>')}</script></body></html>`,
        error: '',
      };
    } catch (err) {
      return {
        ok: false as const,
        srcDoc: '',
        error: err instanceof Error ? err.message : 'JSX/TSX compilation failed.',
      };
    }
  }, [code, mode, iframeDark, localCss]);

  const switchMode = (next: SnippetMode) => {
    setMode(next);
    setCode(next === 'html' ? SAMPLE_HTML_SNIPPET : SAMPLE_REACT_SNIPPET);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => switchMode('html')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              mode === 'html'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>HTML / Tailwind</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('react')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              mode === 'react'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Single-File React (JSX/TSX)</span>
          </button>
        </div>

        {/* Viewport & Sandbox Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {(
              [
                ['mobile', Smartphone, '375px'],
                ['tablet', Tablet, '768px'],
                ['desktop', Monitor, 'Full'],
              ] as const
            ).map(([size, Icon, label]) => (
              <button
                key={size}
                type="button"
                onClick={() => setViewport(size)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors',
                  viewport === size
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIframeDark((d) => !d)}
            title="Toggle preview dark/light class"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
          >
            {iframeDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Reload sandboxed iframe"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compile or Runtime Error Banner */}
      {(!compiled.ok || runtimeError) && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{!compiled.ok ? compiled.error : runtimeError}</span>
        </div>
      )}

      {/* Split Pane: Code Editor + Sandboxed Iframe */}
      <SplitPane
        initialRatio={45}
        left={
          <PaneCard
            title={mode === 'html' ? 'HTML / Tailwind Snippet' : 'React JSX / TSX Snippet'}
            subtitle="local Sucrase compiler"
            className="h-[580px]"
            actions={
              <>
                <CopyButton value={code} label="Copy" />
                <DownloadButton
                  content={code}
                  filename={mode === 'html' ? 'snippet.html' : 'App.tsx'}
                  label="Export"
                />
              </>
            }
          >
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="h-full w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        }
        right={
          <PaneCard
            title="Sandboxed Preview"
            subtitle={`sandbox="allow-scripts" • ${VIEWPORT_WIDTHS[viewport]}`}
            className="h-[580px]"
          >
            <div className="flex h-full w-full justify-center overflow-auto bg-slate-100/80 p-3 dark:bg-zinc-950">
              <iframe
                key={`${reloadNonce}-${mode}`}
                title="UI Snippet Preview"
                sandbox="allow-scripts"
                srcDoc={compiled.ok ? compiled.srcDoc : ''}
                style={{ width: VIEWPORT_WIDTHS[viewport] }}
                className="h-full rounded-xl border border-slate-200 bg-white shadow-sm transition-[width] duration-200 dark:border-zinc-800"
              />
            </div>
          </PaneCard>
        }
      />
    </div>
  );
}
