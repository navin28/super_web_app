import { useEffect, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { FileDown, Image as ImageIcon, Printer, RotateCcw } from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard, SplitPane, useToast } from '@/components/ui';
import { downloadFile } from '@/lib/download';
import { useAppStore } from '@/store/useAppStore';

const SAMPLE_STUDIO_MD = `# LocalForge Architecture Brief

> **100% Client-Side Rendering:** GitHub-Flavored Markdown + Mermaid Diagrams + KaTeX Math.

## System Data Flow

\`\`\`mermaid
flowchart LR
  User["Browser UI (RAM)"] --> Worker["Web Worker"]
  Worker --> DuckDB["DuckDB-WASM"]
  Worker --> Tiktoken["BPE Tokenizer"]
  DuckDB --> Grid["Virtualized Table"]
\`\`\`

## Shannon Entropy Formula

The information density $H(X)$ of a secret string over alphabet $\\Sigma$ is:

$$
H(X) = -\\sum_{i=1}^{n} p(x_i) \\log_2 p(x_i)
$$

For a random 32-char Base64 token, $H(X) \\approx 5.1$ bits/char.

## Capability Matrix

| Feature | Engine | Runs Locally |
| :--- | :--- | :---: |
| GFM Tables & Lists | \`marked\` | ✅ |
| Diagrams | \`mermaid\` | ✅ |
| Math Typesetting | \`katex\` | ✅ |
`;

function renderMarkdownWithMath(rawMd: string): { html: string; mermaidBlocks: string[] } {
  const mermaidBlocks: string[] = [];
  const mathPlaceholders: Array<{ token: string; html: string }> = [];

  // Protect fenced code blocks (extracting mermaid blocks separately)
  let working = rawMd.replace(/```(\w*)\n([\s\S]*?)```/g, (full, lang: string, body: string) => {
    if (lang.toLowerCase() === 'mermaid') {
      const idx = mermaidBlocks.length;
      mermaidBlocks.push(body.trim());
      return `\n\n<div class="lf-mermaid-slot" data-mermaid-idx="${idx}"></div>\n\n`;
    }
    return full;
  });

  // Render block math $$...$$ outside code blocks
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_full, expr: string) => {
    const token = `LFKATEXBLOCK${mathPlaceholders.length}END`;
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      });
      mathPlaceholders.push({ token, html: `<div class="my-3 overflow-x-auto">${rendered}</div>` });
    } catch {
      mathPlaceholders.push({ token, html: `<pre>${expr}</pre>` });
    }
    return token;
  });

  // Render inline math $...$ (avoiding escaped \$ or currency like $100)
  working = working.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (full, expr: string) => {
    if (/^\d/.test(expr) && !/[\\^_+=<>*/]/.test(expr)) return full;
    const token = `LFKATEXINLINE${mathPlaceholders.length}END`;
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
      });
      mathPlaceholders.push({ token, html: rendered });
    } catch {
      mathPlaceholders.push({ token, html: full });
    }
    return token;
  });

  const rawHtml = marked.parse(working, { gfm: true, breaks: false }) as string;
  let sanitized = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['data-mermaid-idx'],
  });

  for (const item of mathPlaceholders) {
    sanitized = sanitized.replace(item.token, item.html);
  }

  return { html: sanitized, mermaidBlocks };
}

export default function MarkdownStudio() {
  const { success, error, info } = useToast();
  const theme = useAppStore((s) => s.theme);
  const [markdown, setMarkdown] = useState(SAMPLE_STUDIO_MD);
  const [renderedHtml, setRenderedHtml] = useState('');
  const [mermaidBlocks, setMermaidBlocks] = useState<string[]>([]);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const { html, mermaidBlocks: blocks } = renderMarkdownWithMath(markdown);
    setRenderedHtml(html);
    setMermaidBlocks(blocks);
  }, [markdown]);

  // Render Mermaid diagrams asynchronously into mounted preview slots
  useEffect(() => {
    const container = previewRef.current;
    if (!container || mermaidBlocks.length === 0) return;

    let cancelled = false;

    async function renderDiagrams() {
      const mermaidMod = await import('mermaid');
      const mermaid = mermaidMod.default;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: theme === 'dark' ? 'dark' : 'default',
      });

      const slots = container!.querySelectorAll<HTMLDivElement>('.lf-mermaid-slot');
      for (const slot of Array.from(slots)) {
        const idx = Number(slot.dataset.mermaidIdx);
        const code = mermaidBlocks[idx];
        if (!code || cancelled) continue;
        try {
          const renderId = `lf-mmd-${idx}-${Date.now()}`;
          const { svg } = await mermaid.render(renderId, code);
          if (!cancelled) {
            slot.innerHTML = `<div class="my-4 flex justify-center overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">${svg}</div>`;
          }
        } catch (err) {
          if (!cancelled) {
            slot.innerHTML = `<pre class="my-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-500">Mermaid syntax error: ${err instanceof Error ? err.message : 'Invalid diagram'}</pre>`;
          }
        }
      }
    }

    void renderDiagrams();
    return () => {
      cancelled = true;
    };
  }, [renderedHtml, mermaidBlocks, theme]);

  const handleExportSvg = () => {
    const svgEl = previewRef.current?.querySelector('.lf-mermaid-slot svg');
    if (!svgEl) {
      info('No Mermaid diagram found', 'Add a ```mermaid code block to export SVG.');
      return;
    }
    const serializer = new XMLSerializer();
    let svgText = serializer.serializeToString(svgEl);
    if (!svgText.includes('xmlns=')) {
      svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    downloadFile(svgText, 'diagram.svg', 'image/svg+xml;charset=utf-8');
    success('Exported diagram.svg');
  };

  const handleExportPng = () => {
    const svgEl = previewRef.current?.querySelector('.lf-mermaid-slot svg') as SVGSVGElement | null;
    if (!svgEl) {
      info('No Mermaid diagram found', 'Add a ```mermaid code block to export PNG.');
      return;
    }

    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(400, Math.ceil(rect.width || 800));
    const height = Math.max(200, Math.ceil(rect.height || 400));

    const serializer = new XMLSerializer();
    let svgText = serializer.serializeToString(svgEl);
    if (!svgText.includes('xmlns=')) {
      svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    const img = new Image();
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = theme === 'dark' ? '#09090b' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (blob) {
          downloadFile(blob, 'diagram.png', 'image/png');
          success('Exported high-DPI diagram.png');
        }
      }, 'image/png');
    };
    img.onerror = () => {
      error('PNG export failed', 'Try exporting SVG or PDF instead.');
    };
    img.src = svgDataUrl;
  };

  const handleExportPdf = () => {
    const htmlContent = previewRef.current?.innerHTML;
    if (!htmlContent) return;

    const printWin = window.open('', '_blank', 'width=960,height=780');
    if (!printWin) {
      error('Pop-up blocked', 'Allow pop-ups briefly to open the local PDF print preview.');
      return;
    }

    // Copy active stylesheets (including KaTeX CSS) so PDF renders identically
    const styleLinks = Array.from(
      document.querySelectorAll('link[rel="stylesheet"], style')
    )
      .map((el) => el.outerHTML)
      .join('\n');

    printWin.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>LocalForge Markdown Export</title>
    ${styleLinks}
    <style>
      body { background: #fff !important; color: #0f172a !important; padding: 32px; max-width: 860px; margin: 0 auto; font-family: ui-sans-serif, system-ui, sans-serif; }
      table { border-collapse: collapse; width: 100%; margin: 16px 0; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
      pre { background: #f8fafc; padding: 12px; border-radius: 8px; overflow-x: auto; }
      @media print { body { padding: 0; } }
    </style>
  </head>
  <body>${htmlContent}</body>
</html>`);
    printWin.document.close();
    printWin.focus();
    window.setTimeout(() => {
      printWin.print();
    }, 300);
  };

  return (
    <div className="space-y-4">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <span className="font-semibold text-slate-800 dark:text-zinc-200">
            GFM + Mermaid + KaTeX
          </span>
          <span>•</span>
          <span>Use <code className="font-mono">```mermaid</code> for diagrams &amp; <code className="font-mono">$$...$$</code> for math</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <FileDown className="h-3.5 w-3.5 text-emerald-500" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-500" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Printer className="h-3.5 w-3.5 text-violet-500" />
            <span>Print / PDF</span>
          </button>
          <CopyButton value={markdown} label="Copy MD" />
          <DownloadButton
            content={markdown}
            filename="document.md"
            mimeType="text/markdown;charset=utf-8"
            label=".md"
          />
        </div>
      </div>

      {/* Split-Pane Editor & Rendered Preview */}
      <SplitPane
        initialRatio={46}
        left={
          <PaneCard
            title="Markdown Source"
            subtitle={`${markdown.split('\n').length} lines`}
            className="h-[580px]"
            actions={
              <button
                type="button"
                onClick={() => setMarkdown(SAMPLE_STUDIO_MD)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
            }
          >
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              spellCheck={false}
              className="h-full w-full resize-none bg-transparent p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        }
        right={
          <PaneCard
            title="Live Rendered Preview"
            subtitle={`${mermaidBlocks.length} diagram(s)`}
            className="h-[580px]"
          >
            <div
              ref={previewRef}
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
              className="p-6 text-sm leading-relaxed text-slate-800 dark:text-zinc-200 [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-emerald-500 [&_blockquote]:bg-emerald-500/8 [&_blockquote]:px-4 [&_blockquote]:py-2 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs dark:[&_code]:bg-zinc-800 [&_h1]:mb-3 [&_h1]:border-b [&_h1]:border-slate-200 [&_h1]:pb-2 [&_h1]:text-2xl [&_h1]:font-bold dark:[&_h1]:border-zinc-800 [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2.5 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-900 [&_pre]:p-3.5 [&_pre]:text-zinc-100 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-1.5 dark:[&_td]:border-zinc-800 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold dark:[&_th]:border-zinc-800 dark:[&_th]:bg-zinc-900 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
            />
          </PaneCard>
        }
      />
    </div>
  );
}
