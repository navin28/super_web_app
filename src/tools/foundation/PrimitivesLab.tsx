import { useMemo, useState } from 'react';
import { FileText, Folder, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  CopyButton,
  DownloadButton,
  Dropzone,
  SplitPaneEditor,
  useToast,
} from '@/components/ui';
import { formatBytes } from '@/lib/download';
import { calculateShannonEntropy } from '@/lib/entropy';

const SAMPLE_INPUT = `{
  "app": "LocalForge",
  "phase": 0,
  "privacy": "100% Local — Zero Data Leaves Your Browser",
  "sampleToken": "tok_demo_9f8a7c6e5d4b3a2f1e0d9c8b7a6f5e4d",
  "primitives": ["Dropzone", "SplitPaneEditor", "CopyButton", "DownloadButton", "ToastProvider"]
}`;

interface DroppedFileMeta {
  name: string;
  path: string;
  size: number;
  type: string;
}

export default function PrimitivesLab() {
  const { info } = useToast();
  const [inputText, setInputText] = useState(SAMPLE_INPUT);
  const [directoryMode, setDirectoryMode] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<DroppedFileMeta[]>([]);

  const outputAnalysis = useMemo(() => {
    const trimmed = inputText.trim();
    const lines = inputText ? inputText.split('\n') : [];
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const bytes = new TextEncoder().encode(inputText).length;
    const entropy = calculateShannonEntropy(trimmed);

    let formattedPreview = inputText;
    let detectedFormat = 'Plain Text';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        formattedPreview = JSON.stringify(parsed, null, 2);
        detectedFormat = 'Valid JSON (auto-formatted)';
      } catch {
        detectedFormat = 'Invalid JSON';
      }
    }

    // Highlight highest-entropy token to preview Phase 1 entropy utility
    const tokens = trimmed.split(/[\s"'`:,{}[\]()]+/).filter((t) => t.length >= 12);
    let topToken = '';
    let topTokenEntropy = 0;
    for (const token of tokens) {
      const score = calculateShannonEntropy(token);
      if (score > topTokenEntropy) {
        topTokenEntropy = score;
        topToken = token;
      }
    }

    const summaryHeader = [
      `// Local Analysis (RAM-only)`,
      `// Format:          ${detectedFormat}`,
      `// Lines / Words:   ${lines.length} lines / ${words} words`,
      `// Byte Size:       ${formatBytes(bytes)}`,
      `// Overall Entropy: ${entropy.toFixed(3)} bits/char`,
      topToken
        ? `// Peak Token:      ${topToken.slice(0, 28)}${topToken.length > 28 ? '…' : ''} (${topTokenEntropy.toFixed(2)} bits/char)`
        : `// Peak Token:      (none ≥ 12 chars)`,
      ``,
    ].join('\n');

    return summaryHeader + formattedPreview;
  }, [inputText]);

  const handleFilesSelected = async (files: File[]) => {
    const metas: DroppedFileMeta[] = files.map((file) => ({
      name: file.name,
      path:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
    }));
    setDroppedFiles(metas);

    // If a single small text file was dropped, preview it in the editor automatically
    if (files.length === 1 && files[0].size <= 256 * 1024) {
      try {
        const text = await files[0].text();
        setInputText(text);
        info(`Loaded ${files[0].name} into editor`, formatBytes(files[0].size));
        return;
      } catch {
        // Fallback to summary toast
      }
    }

    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    info(
      `Inspected ${files.length} local file${files.length === 1 ? '' : 's'}`,
      `Total ${formatBytes(totalSize)} in browser RAM`
    );
  };

  return (
    <div className="space-y-6">
      {/* Split-Pane Editor + Copy & Download Primitives */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Split-Pane Editor, Copy Toast &amp; Local File Export
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Drag the center divider to resize panes (double-click to reset).
          </p>
        </div>

        <SplitPaneEditor
          leftTitle="Input Buffer"
          leftSubtitle="volatile RAM"
          leftValue={inputText}
          onLeftChange={setInputText}
          leftPlaceholder="Paste JSON, logs, or any text to inspect locally..."
          leftActions={
            <>
              <button
                type="button"
                onClick={() => setInputText(SAMPLE_INPUT)}
                title="Reset sample input"
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
              <button
                type="button"
                onClick={() => setInputText('')}
                disabled={!inputText}
                title="Clear input"
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-rose-600 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </>
          }
          rightTitle="Local Inspector Output"
          rightSubtitle="entropy + format"
          rightValue={outputAnalysis}
          rightReadOnly
          rightActions={
            <>
              <CopyButton value={outputAnalysis} toastMessage="Copied analysis to clipboard" />
              <DownloadButton
                content={outputAnalysis}
                filename="localforge-analysis.txt"
                label="Export"
              />
            </>
          }
        />
      </section>

      {/* Dropzone Primitive */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              File &amp; Folder Dropzone Primitive
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Supports single/multi-file selection and recursive folder drops via{' '}
              <code className="font-mono">webkitdirectory</code>.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setDirectoryMode(false)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                !directoryMode
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Files Mode
            </button>
            <button
              type="button"
              onClick={() => setDirectoryMode(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                directoryMode
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Folder className="h-3.5 w-3.5" />
              Folder Mode
            </button>
          </div>
        </div>

        <Dropzone
          directory={directoryMode}
          multiple
          onFilesSelected={handleFilesSelected}
          hint={
            directoryMode
              ? 'Drop any local directory — relative paths preserved in RAM'
              : 'Drop a single small text/JSON file to auto-load it into the editor above'
          }
        />

        {droppedFiles.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Dropped Files ({droppedFiles.length})
              </span>
              <button
                type="button"
                onClick={() => setDroppedFiles([])}
                className="text-xs text-slate-500 hover:text-rose-500 dark:text-zinc-400"
              >
                Clear list
              </button>
            </div>
            <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto font-mono text-xs dark:divide-zinc-800/80">
              {droppedFiles.slice(0, 50).map((file, idx) => (
                <li
                  key={`${file.path}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2"
                >
                  <span className="truncate text-slate-700 dark:text-zinc-300">{file.path}</span>
                  <span className="shrink-0 text-slate-400 dark:text-zinc-500">
                    {formatBytes(file.size)}
                  </span>
                </li>
              ))}
              {droppedFiles.length > 50 && (
                <li className="px-3.5 py-2 text-center text-slate-400 dark:text-zinc-500">
                  + {droppedFiles.length - 50} more files in RAM
                </li>
              )}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
