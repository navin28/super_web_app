import { useCallback, useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { CopyButton, DownloadButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/download';

const DEFAULT_IGNORE_RULES = `# Dependencies & VCS
node_modules
.git
.svn
.hg

# Build outputs
dist
build
out
.next
.nuxt
.svelte-kit
coverage
target
__pycache__
.venv
venv

# Lockfiles & generated artifacts
package-lock.json
pnpm-lock.yaml
yarn.lock
bun.lockb
Cargo.lock
poetry.lock
Gemfile.lock
composer.lock
*.min.js
*.min.css
*.map
*.log
.DS_Store`;

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp', 'tiff', 'psd',
  'mp3', 'mp4', 'wav', 'ogg', 'webm', 'mov', 'avi', 'mkv', 'flac',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'zip', 'tar', 'gz', 'tgz', 'bz2', '7z', 'rar', 'xz',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'exe', 'dll', 'so', 'dylib', 'bin', 'wasm', 'pyc', 'class', 'o', 'a',
  'sqlite', 'db', 'parquet', 'arrow', 'ico', 'icns',
]);

const EXT_TO_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  md: 'markdown',
  mdx: 'mdx',
  css: 'css',
  scss: 'scss',
  html: 'html',
  xml: 'xml',
  svg: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  py: 'python',
  rs: 'rust',
  go: 'go',
  rb: 'ruby',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  cpp: 'cpp',
  h: 'c',
  hpp: 'cpp',
  sh: 'bash',
  zsh: 'bash',
  bash: 'bash',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  dockerfile: 'dockerfile',
  env: 'dotenv',
};

interface ScannedFile {
  path: string;
  size: number;
  content: string;
  tokens: number;
  isBinary: boolean;
  skippedReason?: string;
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
  file?: ScannedFile;
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  // Fast heuristic (~3.7 chars per token for code)
  return Math.max(1, Math.ceil(text.length / 3.7));
}

function getExtension(path: string): string {
  const base = path.split('/').pop()?.toLowerCase() ?? '';
  if (base === 'dockerfile') return 'dockerfile';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1) : '';
}

function compileIgnoreMatchers(rulesText: string): Array<(path: string) => boolean> {
  const lines = rulesText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  return lines.map((raw) => {
    const clean = raw.replace(/^\/+/, '').replace(/\/+$/, '');
    const escaped = clean
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]');

    const hasSlash = clean.includes('/');
    const regex = hasSlash
      ? new RegExp(`(^|/)${escaped}(/|$)`, 'i')
      : new RegExp(`(^|/)${escaped}(/|$)`, 'i');

    return (path: string) => regex.test(path);
  });
}

async function detectBinary(file: File): Promise<boolean> {
  const ext = getExtension(file.name);
  if (BINARY_EXTENSIONS.has(ext)) return true;

  const slice = file.slice(0, 4096);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return false;

  let suspicious = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0) return true; // Null byte strongly indicates binary
    if (b < 7 || (b > 14 && b < 32)) suspicious++;
  }
  return suspicious / bytes.length > 0.15;
}

function buildTree(files: ScannedFile[]): TreeNode {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let current = root;
    let accum = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accum = accum ? `${accum}/${part}` : part;
      const isLast = i === parts.length - 1;

      let child = current.children.find((c) => c.name === part && c.isDir === !isLast);
      if (!child) {
        child = {
          name: part,
          path: accum,
          isDir: !isLast,
          children: [],
          file: isLast ? file : undefined,
        };
        current.children.push(child);
      }
      current = child;
    }
  }

  const sortNode = (node: TreeNode) => {
    node.children.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    node.children.forEach(sortNode);
  };
  sortNode(root);

  return root;
}

function renderAsciiTree(node: TreeNode, prefix = ''): string {
  const lines: string[] = [];
  node.children.forEach((child, idx) => {
    const isLast = idx === node.children.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const suffix = child.isDir ? '/' : '';
    lines.push(`${prefix}${connector}${child.name}${suffix}`);
    if (child.isDir) {
      const nextPrefix = prefix + (isLast ? '    ' : '│   ');
      const nested = renderAsciiTree(child, nextPrefix);
      if (nested) lines.push(nested);
    }
  });
  return lines.join('\n');
}

function addLineNumbers(content: string): string {
  const lines = content.split('\n');
  const width = String(lines.length).length;
  return lines.map((line, i) => `${String(i + 1).padStart(width, ' ')} | ${line}`).join('\n');
}

function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default function FolderFlattener() {
  const { success, info, error } = useToast();
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [scannedFiles, setScannedFiles] = useState<ScannedFile[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [ignoreRules, setIgnoreRules] = useState(DEFAULT_IGNORE_RULES);
  const [showIgnoreEditor, setShowIgnoreEditor] = useState(false);
  const [maxFileSizeKb, setMaxFileSizeKb] = useState(512);
  const [outputFormat, setOutputFormat] = useState<'xml' | 'markdown'>('xml');
  const [includeTree, setIncludeTree] = useState(true);
  const [includeLineNumbers, setIncludeLineNumbers] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());

  const processFiles = useCallback(
    async (files: File[], rules: string, maxKb: number) => {
      if (files.length === 0) return;
      setIsScanning(true);
      try {
        const matchers = compileIgnoreMatchers(rules);
        const maxBytes = maxKb * 1024;
        const results: ScannedFile[] = [];

        for (const file of files) {
          const relPath =
            (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
          const normalizedPath = relPath.replace(/^\/+/, '');

          if (matchers.some((fn) => fn(normalizedPath))) {
            continue;
          }

          if (file.size > maxBytes) {
            results.push({
              path: normalizedPath,
              size: file.size,
              content: '',
              tokens: 0,
              isBinary: false,
              skippedReason: `> ${maxKb} KB`,
            });
            continue;
          }

          const isBin = await detectBinary(file);
          if (isBin) {
            results.push({
              path: normalizedPath,
              size: file.size,
              content: '',
              tokens: 0,
              isBinary: true,
              skippedReason: 'binary',
            });
            continue;
          }

          const content = await file.text();
          results.push({
            path: normalizedPath,
            size: file.size,
            content,
            tokens: estimateTokens(content),
            isBinary: false,
          });
        }

        results.sort((a, b) => a.path.localeCompare(b.path));
        setScannedFiles(results);
        const autoSelected = new Set(
          results.filter((f) => !f.isBinary && !f.skippedReason).map((f) => f.path)
        );
        setSelectedPaths(autoSelected);
        info(
          `Scanned ${results.length} matching files`,
          `${autoSelected.size} text files selected in browser RAM`
        );
      } catch {
        error('Failed to read local directory', 'Check folder permissions and try again.');
      } finally {
        setIsScanning(false);
      }
    },
    [info, error]
  );

  const handleFilesSelected = async (files: File[]) => {
    setRawFiles(files);
    await processFiles(files, ignoreRules, maxFileSizeKb);
  };

  // Optional native File System Access API picker
  const handleNativeDirectoryPicker = async () => {
    const win = window as Window & {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!win.showDirectoryPicker) {
      info('Use the dropzone below', 'Your browser uses webkitdirectory instead of showDirectoryPicker.');
      return;
    }

    try {
      const dirHandle = await win.showDirectoryPicker();
      const collected: File[] = [];
      const matchers = compileIgnoreMatchers(ignoreRules);

      const walk = async (handle: FileSystemDirectoryHandle, prefix: string) => {
        const iter = (
          handle as FileSystemDirectoryHandle & {
            values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
          }
        ).values();

        for await (const entry of iter) {
          const entryPath = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (matchers.some((fn) => fn(entryPath))) continue;

          if (entry.kind === 'directory') {
            await walk(entry, entryPath);
          } else {
            const file = await entry.getFile();
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: entryPath,
                configurable: true,
              });
            } catch {
              // ignore
            }
            collected.push(file);
          }
        }
      };

      setIsScanning(true);
      await walk(dirHandle, dirHandle.name);
      setRawFiles(collected);
      await processFiles(collected, ignoreRules, maxFileSizeKb);
    } catch (err) {
      setIsScanning(false);
      if ((err as Error)?.name !== 'AbortError') {
        error('Directory picker failed', 'Try dragging and dropping the folder instead.');
      }
    }
  };

  const handleReapplyFilters = async () => {
    if (rawFiles.length > 0) {
      await processFiles(rawFiles, ignoreRules, maxFileSizeKb);
      success('Applied ignore rules');
    }
  };

  const selectableFiles = useMemo(
    () => scannedFiles.filter((f) => !f.isBinary && !f.skippedReason),
    [scannedFiles]
  );

  const filteredTreeFiles = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return scannedFiles;
    return scannedFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [scannedFiles, searchFilter]);

  const treeRoot = useMemo(() => buildTree(filteredTreeFiles), [filteredTreeFiles]);

  const includedFiles = useMemo(
    () => selectableFiles.filter((f) => selectedPaths.has(f.path)),
    [selectableFiles, selectedPaths]
  );

  const stats = useMemo(() => {
    const totalBytes = includedFiles.reduce((sum, f) => sum + f.size, 0);
    const totalTokens = includedFiles.reduce((sum, f) => sum + f.tokens, 0);
    const skippedCount = scannedFiles.length - selectableFiles.length;
    return { totalBytes, totalTokens, skippedCount };
  }, [includedFiles, scannedFiles.length, selectableFiles.length]);

  const flattenedOutput = useMemo(() => {
    if (includedFiles.length === 0) return '';

    const selectedTree = includeTree ? renderAsciiTree(buildTree(includedFiles)) : '';

    if (outputFormat === 'xml') {
      const parts: string[] = ['<codebase>'];
      if (includeTree && selectedTree) {
        parts.push(`<directory_tree>\n${selectedTree}\n</directory_tree>`);
      }
      parts.push('<files>');
      for (const file of includedFiles) {
        const body = includeLineNumbers ? addLineNumbers(file.content) : file.content;
        parts.push(
          `<file path="${escapeXmlAttr(file.path)}" tokens="${file.tokens}">\n${body}\n</file>`
        );
      }
      parts.push('</files>');
      parts.push('</codebase>');
      return parts.join('\n\n');
    }

    const parts: string[] = [];
    if (includeTree && selectedTree) {
      parts.push(`## Directory Tree\n\n\`\`\`text\n${selectedTree}\n\`\`\``);
    }
    for (const file of includedFiles) {
      const lang = EXT_TO_LANG[getExtension(file.path)] ?? '';
      const body = includeLineNumbers ? addLineNumbers(file.content) : file.content;
      const fence = body.includes('```') ? '~~~~' : '```';
      parts.push(
        `### \`${file.path}\` (~${file.tokens.toLocaleString()} tokens)\n\n${fence}${lang}\n${body}\n${fence}`
      );
    }
    return parts.join('\n\n');
  }, [includedFiles, outputFormat, includeTree, includeLineNumbers]);

  const toggleFile = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleDirCollapse = (path: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleAll = (select: boolean) => {
    if (select) {
      setSelectedPaths(new Set(selectableFiles.map((f) => f.path)));
    } else {
      setSelectedPaths(new Set());
    }
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.isDir) {
        const collapsed = collapsedDirs.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDirCollapse(node.path)}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              {collapsed ? (
                <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {!collapsed && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }

      const file = node.file!;
      const disabled = file.isBinary || Boolean(file.skippedReason);
      const checked = selectedPaths.has(file.path);

      return (
        <button
          key={file.path}
          type="button"
          disabled={disabled}
          onClick={() => toggleFile(file.path)}
          style={{ paddingLeft: `${depth * 14 + 12}px` }}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-md py-1 pr-2 text-left text-xs transition-colors',
            disabled
              ? 'cursor-not-allowed opacity-45'
              : 'hover:bg-slate-100 dark:hover:bg-zinc-800/70'
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {disabled ? (
              <Square className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-zinc-700" />
            ) : checked ? (
              <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : (
              <Square className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-600" />
            )}
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
            <span className="truncate font-mono text-[11px] text-slate-700 dark:text-zinc-300">
              {node.name}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400 dark:text-zinc-500">
            {file.skippedReason ? (
              <span className="rounded bg-slate-200 px-1 py-0.5 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                {file.skippedReason}
              </span>
            ) : (
              `~${file.tokens.toLocaleString()} tok`
            )}
          </span>
        </button>
      );
    });

  const supportsFsAccess =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  return (
    <div className="space-y-4">
      {/* Top Action & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setOutputFormat('xml')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors',
                outputFormat === 'xml'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <Code2 className="h-3.5 w-3.5" />
              XML Prompt
            </button>
            <button
              type="button"
              onClick={() => setOutputFormat('markdown')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors',
                outputFormat === 'markdown'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              Markdown
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={includeTree}
              onChange={(e) => setIncludeTree(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>File tree</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={includeLineNumbers}
              onChange={(e) => setIncludeLineNumbers(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Line numbers</span>
          </label>

          <button
            type="button"
            onClick={() => setShowIgnoreEditor((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
              showIgnoreEditor
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800'
            )}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Ignore Rules (.gitignore)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supportsFsAccess && (
            <button
              type="button"
              onClick={handleNativeDirectoryPicker}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <FolderOpen className="h-3.5 w-3.5 text-emerald-500" />
              <span>Pick Folder (FS API)</span>
            </button>
          )}
          {scannedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setRawFiles([]);
                setScannedFiles([]);
                setSelectedPaths(new Set());
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-500 hover:text-rose-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Ignore Rules Editor */}
      {showIgnoreEditor && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                Editable Ignore Patterns &amp; Size Cap
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                One glob pattern per line (comments start with <code className="font-mono">#</code>).
                Binary files are always skipped automatically.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
                <span>Max file KB:</span>
                <input
                  type="number"
                  min={16}
                  max={5120}
                  value={maxFileSizeKb}
                  onChange={(e) => setMaxFileSizeKb(Math.max(16, Number(e.target.value) || 512))}
                  className="w-20 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                />
              </label>
              {rawFiles.length > 0 && (
                <button
                  type="button"
                  onClick={handleReapplyFilters}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Re-apply Filters
                </button>
              )}
            </div>
          </div>
          <textarea
            value={ignoreRules}
            onChange={(e) => setIgnoreRules(e.target.value)}
            rows={7}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
          />
        </div>
      )}

      {/* Dropzone (full when empty, compact when loaded) */}
      <Dropzone
        directory
        compact={scannedFiles.length > 0}
        onFilesSelected={handleFilesSelected}
        title={
          isScanning
            ? 'Scanning directory locally...'
            : scannedFiles.length > 0
              ? 'Drop another folder to replace current workspace'
              : 'Drop a project folder or click to select a local directory'
        }
        description="Auto-ignores node_modules, .git, dist, lockfiles, and binary files. Preserves directory structure."
        disabled={isScanning}
      />

      {/* Stats Summary + Tree & Prompt Output */}
      {scannedFiles.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Selected Files
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-zinc-100">
                {includedFiles.length}{' '}
                <span className="text-xs font-normal text-slate-400">
                  / {selectableFiles.length}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Estimated Tokens
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                ~{stats.totalTokens.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Total Payload
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-zinc-100">
                {formatBytes(stats.totalBytes)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Auto-Skipped (Bin/Large)
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-600 dark:text-zinc-400">
                {stats.skippedCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: Interactive File Tree */}
            <div className="lg:col-span-5">
              <PaneCard
                title="File Tree"
                subtitle={`${includedFiles.length} included`}
                className="h-[520px]"
                actions={
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => toggleAll(true)}
                      className="rounded px-1.5 py-0.5 text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAll(false)}
                      className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      None
                    </button>
                  </div>
                }
              >
                <div className="flex h-full flex-col">
                  <div className="border-b border-slate-200 p-2 dark:border-zinc-800">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={searchFilter}
                        onChange={(e) => setSearchFilter(e.target.value)}
                        placeholder="Filter file paths..."
                        className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-zinc-200 dark:placeholder:text-zinc-500"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-1.5">
                    {renderTreeNodes(treeRoot.children)}
                  </div>
                </div>
              </PaneCard>
            </div>

            {/* Right: Flattened Prompt Output */}
            <div className="lg:col-span-7">
              <PaneCard
                title={outputFormat === 'xml' ? 'Flattened XML Prompt' : 'Flattened Markdown Prompt'}
                subtitle={`~${estimateTokens(flattenedOutput).toLocaleString()} total tok`}
                className="h-[520px]"
                actions={
                  <>
                    <CopyButton
                      value={flattenedOutput}
                      disabled={!flattenedOutput}
                      toastMessage={`Copied ${outputFormat.toUpperCase()} prompt (${includedFiles.length} files)`}
                    />
                    <DownloadButton
                      content={flattenedOutput}
                      filename={outputFormat === 'xml' ? 'codebase-prompt.xml' : 'codebase-prompt.md'}
                      mimeType={
                        outputFormat === 'xml'
                          ? 'application/xml;charset=utf-8'
                          : 'text/markdown;charset=utf-8'
                      }
                      disabled={!flattenedOutput}
                      label="Export"
                    />
                  </>
                }
                footer={
                  <>
                    <span>{flattenedOutput.split('\n').length.toLocaleString()} lines</span>
                    <span>{formatBytes(new TextEncoder().encode(flattenedOutput).length)}</span>
                  </>
                }
              >
                <textarea
                  readOnly
                  value={flattenedOutput}
                  placeholder="Select files from the tree to generate your LLM prompt..."
                  spellCheck={false}
                  className="h-full w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
                />
              </PaneCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
