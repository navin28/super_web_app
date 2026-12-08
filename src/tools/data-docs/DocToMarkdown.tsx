import { useMemo, useState } from 'react';
import TurndownService from 'turndown';
import {
  FileCode2,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { CopyButton, DownloadButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/download';

const SAMPLE_HTML = `<article>
  <h1>Q4 Architecture Migration Plan</h1>
  <p>This document outlines the shift to a <strong>100% client-side</strong> static architecture using Web Workers and WebAssembly.</p>
  <h2>Target Services</h2>
  <table>
    <thead>
      <tr>
        <th>Component</th>
        <th>Runtime</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>SQL Data Explorer</td>
        <td>DuckDB-WASM</td>
        <td>Ready</td>
      </tr>
      <tr>
        <td>PDF Converter</td>
        <td>PDF.js Worker</td>
        <td>Ready</td>
      </tr>
    </tbody>
  </table>
  <h2>Verification Command</h2>
  <pre><code class="language-bash">npm run build &amp;&amp; npm run preview</code></pre>
</article>`;

function createMarkdownConverter(stripChrome: boolean): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });

  if (stripChrome) {
    td.remove(['script', 'style', 'noscript', 'iframe']);
    td.remove((node) => node.nodeName.toLowerCase() === 'svg');
  }

  // GFM Table rule so HTML & DOCX tables become clean Markdown pipe tables
  td.addRule('gfmTable', {
    filter: 'table',
    replacement: (_content, node) => {
      const tableEl = node as HTMLTableElement;
      const rows = Array.from(tableEl.querySelectorAll('tr'));
      if (rows.length === 0) return '';

      const matrix: string[][] = rows.map((row) =>
        Array.from(row.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent ?? '')
            .replace(/\s+/g, ' ')
            .replace(/\|/g, '\\|')
            .trim()
        )
      );

      const colCount = Math.max(...matrix.map((r) => r.length), 1);
      const padRow = (r: string[]) =>
        Array.from({ length: colCount }, (_, i) => r[i] ?? '');

      const header = padRow(matrix[0]);
      const sep = Array.from({ length: colCount }, () => '---');
      const body = matrix.slice(1).map(padRow);

      const lines = [
        `| ${header.join(' | ')} |`,
        `| ${sep.join(' | ')} |`,
        ...body.map((r) => `| ${r.join(' | ')} |`),
      ];
      return `\n\n${lines.join('\n')}\n\n`;
    },
  });

  // Strikethrough rule
  td.addRule('strikethrough', {
    filter: ['del', 's'],
    replacement: (content) => `~~${content}~~`,
  });

  return td;
}

function cleanMarkdownWhitespace(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface PdfTextItemLike {
  str: string;
  transform: number[];
}

async function convertPdfToMarkdown(
  buffer: ArrayBuffer,
  includePageHeaders: boolean,
  onProgress: (page: number, total: number) => void
): Promise<{ markdown: string; pages: number }> {
  const [pdfjsLib, workerUrlMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageBlocks: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress(p, pdf.numPages);
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();
    const items: PdfTextItemLike[] = [];
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && typeof rawItem.str === 'string' && 'transform' in rawItem) {
        items.push({ str: rawItem.str, transform: rawItem.transform as number[] });
      }
    }

    if (items.length === 0) continue;

    // Collect median font height on page to detect headings heuristically
    const heights = items
      .filter((i) => i.str.trim().length > 0)
      .map((i) => Math.abs(i.transform[3] || i.transform[0] || 10));
    const sortedHeights = [...heights].sort((a, b) => a - b);
    const bodyHeight = sortedHeights[Math.floor(sortedHeights.length / 2)] || 11;

    // Group items into visual lines by Y coordinate
    const lineGroups: Array<{ y: number; height: number; items: Array<{ x: number; text: string }> }> = [];
    const yTolerance = Math.max(2.5, bodyHeight * 0.35);

    for (const item of items) {
      if (!item.str) continue;
      const x = item.transform[4] ?? 0;
      const y = item.transform[5] ?? 0;
      const h = Math.abs(item.transform[3] || item.transform[0] || bodyHeight);

      let line = lineGroups.find((g) => Math.abs(g.y - y) <= yTolerance);
      if (!line) {
        line = { y, height: h, items: [] };
        lineGroups.push(line);
      } else {
        line.height = Math.max(line.height, h);
      }
      line.items.push({ x, text: item.str });
    }

    // PDF Y coordinates run bottom-to-top, so sort descending
    lineGroups.sort((a, b) => b.y - a.y);

    const mdLines: string[] = [];
    if (includePageHeaders && pdf.numPages > 1) {
      mdLines.push(`<!-- Page ${p} of ${pdf.numPages} -->`);
    }

    for (const line of lineGroups) {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < line.items.length; i++) {
        const curr = line.items[i];
        if (i > 0) {
          const prev = line.items[i - 1];
          const gap = curr.x - prev.x;
          if (gap > bodyHeight * 3 && !text.endsWith(' ') && !curr.text.startsWith(' ')) {
            text += '  ';
          } else if (!text.endsWith(' ') && !curr.text.startsWith(' ')) {
            text += ' ';
          }
        }
        text += curr.text;
      }

      const trimmed = text.replace(/\s{2,}/g, ' ').trim();
      if (!trimmed) continue;

      // Heading heuristics based on font size relative to body text
      if (line.height >= bodyHeight * 1.55 && trimmed.length < 120) {
        mdLines.push(`\n# ${trimmed}\n`);
      } else if (line.height >= bodyHeight * 1.28 && trimmed.length < 120) {
        mdLines.push(`\n## ${trimmed}\n`);
      } else if (/^[•▪◦‣–-]\s+/.test(trimmed)) {
        mdLines.push(`- ${trimmed.replace(/^[•▪◦‣–-]\s+/, '')}`);
      } else {
        mdLines.push(trimmed);
      }
    }

    pageBlocks.push(mdLines.join('\n'));
  }

  return {
    markdown: cleanMarkdownWhitespace(pageBlocks.join('\n\n---\n\n')),
    pages: pdf.numPages,
  };
}

export default function DocToMarkdown() {
  const { success, error } = useToast();
  const [mode, setMode] = useState<'file' | 'html'>('file');
  const [htmlInput, setHtmlInput] = useState(SAMPLE_HTML);
  const [fileMarkdown, setFileMarkdown] = useState('');
  const [sourceMeta, setSourceMeta] = useState<{
    name: string;
    size: number;
    kind: string;
    details: string;
  } | null>(null);
  const [includePageMarkers, setIncludePageMarkers] = useState(true);
  const [stripHtmlChrome, setStripHtmlChrome] = useState(true);
  const [isConverting, setIsConverting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');

  const htmlMarkdown = useMemo(() => {
    if (!htmlInput.trim()) return '';
    try {
      const td = createMarkdownConverter(stripHtmlChrome);
      return cleanMarkdownWhitespace(td.turndown(htmlInput));
    } catch {
      return '';
    }
  }, [htmlInput, stripHtmlChrome]);

  const activeMarkdown = mode === 'html' ? htmlMarkdown : fileMarkdown;
  const outputFilename = sourceMeta
    ? `${sourceMeta.name.replace(/\.[^.]+$/, '')}.md`
    : 'converted.md';
  const estTokens = activeMarkdown ? Math.ceil(activeMarkdown.length / 3.8) : 0;

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    setIsConverting(true);
    setProgressLabel(`Reading ${file.name}...`);

    try {
      if (ext === 'pdf') {
        const buffer = await file.arrayBuffer();
        const { markdown, pages } = await convertPdfToMarkdown(
          buffer,
          includePageMarkers,
          (curr, total) => setProgressLabel(`Extracting PDF page ${curr} / ${total}...`)
        );
        setFileMarkdown(markdown);
        setSourceMeta({
          name: file.name,
          size: file.size,
          kind: 'PDF',
          details: `${pages} page${pages === 1 ? '' : 's'}`,
        });
        success(`Converted ${file.name} (${pages} pages) to Markdown`);
      } else if (ext === 'docx') {
        setProgressLabel('Converting DOCX via Mammoth...');
        const buffer = await file.arrayBuffer();
        const mammoth = await import('mammoth/mammoth.browser');
        const res = await mammoth.convertToHtml({ arrayBuffer: buffer });
        const td = createMarkdownConverter(stripHtmlChrome);
        const md = cleanMarkdownWhitespace(td.turndown(res.value));
        setFileMarkdown(md);
        setSourceMeta({
          name: file.name,
          size: file.size,
          kind: 'DOCX',
          details: `${res.messages.length} warning(s)`,
        });
        success(`Converted ${file.name} to clean Markdown`);
      } else if (ext === 'html' || ext === 'htm' || file.type.includes('html')) {
        const htmlText = await file.text();
        setHtmlInput(htmlText);
        const td = createMarkdownConverter(stripHtmlChrome);
        const md = cleanMarkdownWhitespace(td.turndown(htmlText));
        setFileMarkdown(md);
        setSourceMeta({
          name: file.name,
          size: file.size,
          kind: 'HTML',
          details: 'GFM + Tables',
        });
        success(`Converted ${file.name} to Markdown`);
      } else {
        error(
          'Unsupported file type',
          'Drop a .pdf, .docx, .html, or .htm file (or use Paste HTML mode).'
        );
      }
    } catch (err) {
      error(
        'Conversion failed',
        err instanceof Error ? err.message : 'Could not parse document locally.'
      );
    } finally {
      setIsConverting(false);
      setProgressLabel('');
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode & Options Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setMode('file')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              mode === 'file'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Drop PDF / DOCX / HTML</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('html')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              mode === 'html'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>Paste HTML → Markdown</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-zinc-300">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={includePageMarkers}
              onChange={(e) => setIncludePageMarkers(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>PDF page markers</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={stripHtmlChrome}
              onChange={(e) => setStripHtmlChrome(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Strip scripts/styles</span>
          </label>
        </div>
      </div>

      {mode === 'file' ? (
        <div className="space-y-4">
          <Dropzone
            multiple={false}
            compact={Boolean(fileMarkdown)}
            accept=".pdf,.docx,.html,.htm"
            disabled={isConverting}
            onFilesSelected={handleFilesSelected}
            title={
              isConverting
                ? progressLabel || 'Converting locally...'
                : 'Drop a PDF, DOCX, or HTML document here'
            }
            description="PDF.js Worker + Mammoth + Turndown GFM run 100% client-side with preserved headings and tables."
          />

          {isConverting && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{progressLabel}</span>
            </div>
          )}

          <PaneCard
            title="Clean LLM-Ready Markdown"
            subtitle={
              sourceMeta
                ? `${sourceMeta.name} (${sourceMeta.kind} • ${formatBytes(sourceMeta.size)} • ${sourceMeta.details})`
                : 'drop a document above'
            }
            className="min-h-[420px]"
            actions={
              <>
                <CopyButton
                  value={fileMarkdown}
                  disabled={!fileMarkdown}
                  toastMessage="Copied Markdown to clipboard"
                />
                <DownloadButton
                  content={fileMarkdown}
                  filename={outputFilename}
                  mimeType="text/markdown;charset=utf-8"
                  disabled={!fileMarkdown}
                  label="Download .md"
                />
              </>
            }
            footer={
              <>
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-emerald-500" />
                  ~{estTokens.toLocaleString()} est. tokens
                </span>
                <span>{fileMarkdown.length.toLocaleString()} chars</span>
              </>
            }
          >
            <textarea
              value={fileMarkdown}
              onChange={(e) => setFileMarkdown(e.target.value)}
              placeholder="Converted Markdown will appear here — editable before copying or downloading..."
              spellCheck={false}
              className="h-full min-h-[340px] w-full resize-none bg-transparent p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PaneCard
            title="Raw HTML Input"
            subtitle="preserves headings, code & tables"
            className="min-h-[460px]"
            actions={
              <button
                type="button"
                onClick={() => setHtmlInput(SAMPLE_HTML)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
            }
          >
            <textarea
              value={htmlInput}
              onChange={(e) => setHtmlInput(e.target.value)}
              spellCheck={false}
              placeholder="Paste HTML markup here..."
              className="h-full min-h-[380px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>

          <PaneCard
            title="Clean Markdown Output"
            subtitle={`~${estTokens.toLocaleString()} tok`}
            className="min-h-[460px]"
            actions={
              <>
                <CopyButton
                  value={htmlMarkdown}
                  disabled={!htmlMarkdown}
                  toastMessage="Copied Markdown"
                />
                <DownloadButton
                  content={htmlMarkdown}
                  filename="converted.md"
                  mimeType="text/markdown;charset=utf-8"
                  disabled={!htmlMarkdown}
                  label="Download .md"
                />
              </>
            }
          >
            <textarea
              readOnly
              value={htmlMarkdown}
              spellCheck={false}
              className="h-full min-h-[380px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>
      )}
    </div>
  );
}
