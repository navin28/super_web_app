import { useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CopyButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { downloadFile, formatBytes } from '@/lib/download';

type ImageFormat = 'image/webp' | 'image/avif' | 'image/jpeg' | 'image/png';

interface CompressedItem {
  id: string;
  originalName: string;
  outputName: string;
  originalSize: number;
  outputSize: number;
  width: number;
  height: number;
  actualMime: string;
  blob: Blob;
  previewUrl: string;
}

const FORMAT_EXT: Record<ImageFormat, string> = {
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Browser could not encode ${mime}.`));
      },
      mime,
      quality
    );
  });
}

async function renderScaledCanvas(
  bitmap: ImageBitmap,
  targetWidth: number,
  targetHeight: number,
  fillBg?: string
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (fillBg) {
    ctx.fillStyle = fillBg;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  return canvas;
}

/**
 * Builds a valid multi-icon Windows/Browser .ico binary embedding PNG payloads.
 */
async function buildIcoFromPngBlobs(entries: Array<{ size: number; blob: Blob }>): Promise<Blob> {
  const buffers = await Promise.all(entries.map((e) => e.blob.arrayBuffer()));
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const totalBytes = headerSize + buffers.reduce((sum, b) => sum + b.byteLength, 0);

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  // ICONDIR header
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type 1 = ICO
  view.setUint16(4, count, true);

  let dataOffset = headerSize;
  for (let i = 0; i < count; i++) {
    const dim = entries[i].size >= 256 ? 0 : entries[i].size;
    const byteLen = buffers[i].byteLength;
    const entryOffset = 6 + i * 16;
    view.setUint8(entryOffset, dim);
    view.setUint8(entryOffset + 1, dim);
    view.setUint8(entryOffset + 2, 0); // palette
    view.setUint8(entryOffset + 3, 0); // reserved
    view.setUint16(entryOffset + 4, 1, true); // planes
    view.setUint16(entryOffset + 6, 32, true); // bpp
    view.setUint32(entryOffset + 8, byteLen, true);
    view.setUint32(entryOffset + 12, dataOffset, true);

    out.set(new Uint8Array(buffers[i]), dataOffset);
    dataOffset += byteLen;
  }

  return new Blob([out], { type: 'image/x-icon' });
}

export default function ImageCompressor() {
  const { success, error, info } = useToast();
  const [activeTab, setActiveTab] = useState<'compress' | 'favicon'>('compress');

  // Bulk Compressor state
  const [format, setFormat] = useState<ImageFormat>('image/webp');
  const [quality, setQuality] = useState(82);
  const [maxWidth, setMaxWidth] = useState<number>(1920);
  const [enableResize, setEnableResize] = useState(false);
  const [items, setItems] = useState<CompressedItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Favicon & OG Pack state
  const [ogTitle, setOgTitle] = useState('LocalForge Super-App');
  const [ogSubtitle, setOgSubtitle] = useState('100% Local Developer & Vibe-Coder Utilities');
  const [ogBgHex, setOgBgHex] = useState('#09090b');
  const [brandFile, setBrandFile] = useState<File | null>(null);
  const [isGeneratingPack, setIsGeneratingPack] = useState(false);

  const handleBulkConvert = async (files: File[]) => {
    setIsProcessing(true);
    try {
      const processed: CompressedItem[] = [];
      let avifFallbackNoted = false;

      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const bitmap = await createImageBitmap(file);
        let targetW = bitmap.width;
        let targetH = bitmap.height;

        if (enableResize && maxWidth > 0 && bitmap.width > maxWidth) {
          const ratio = maxWidth / bitmap.width;
          targetW = maxWidth;
          targetH = Math.max(1, Math.round(bitmap.height * ratio));
        }

        const fillBg = format === 'image/jpeg' ? '#ffffff' : undefined;
        // Drawing onto a fresh Canvas automatically strips all EXIF, GPS & camera metadata
        const canvas = await renderScaledCanvas(bitmap, targetW, targetH, fillBg);
        bitmap.close();

        let blob = await canvasToBlob(canvas, format, quality / 100);
        let actualMime = blob.type || format;

        // Some browsers silently fall back to image/png if AVIF encoding isn't supported
        if (format === 'image/avif' && actualMime !== 'image/avif') {
          blob = await canvasToBlob(canvas, 'image/webp', quality / 100);
          actualMime = blob.type || 'image/webp';
          avifFallbackNoted = true;
        }

        const ext =
          actualMime === 'image/avif'
            ? 'avif'
            : actualMime === 'image/jpeg'
              ? 'jpg'
              : actualMime === 'image/png'
                ? 'png'
                : FORMAT_EXT[format];

        const baseName = file.name.replace(/\.[^.]+$/, '');
        processed.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          originalName: file.name,
          outputName: `${baseName}.${ext}`,
          originalSize: file.size,
          outputSize: blob.size,
          width: targetW,
          height: targetH,
          actualMime,
          blob,
          previewUrl: URL.createObjectURL(blob),
        });
      }

      if (processed.length === 0) {
        error('No supported images found', 'Drop PNG, JPG, WebP, GIF, or SVG image files.');
        return;
      }

      setItems((prev) => [...processed, ...prev]);
      if (avifFallbackNoted) {
        info('AVIF encoder unavailable in this browser', 'Automatically encoded as WebP instead.');
      } else {
        success(
          `Converted ${processed.length} image${processed.length === 1 ? '' : 's'}`,
          'EXIF metadata stripped locally via Canvas.'
        );
      }
    } catch (err) {
      error('Image conversion failed', err instanceof Error ? err.message : 'Unable to decode image.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadAllZip = async () => {
    if (items.length === 0) return;
    const zip = new JSZip();
    items.forEach((item, idx) => {
      zip.file(`${idx + 1}-${item.outputName}`, item.blob);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadFile(zipBlob, 'localforge-compressed-images.zip', 'application/zip');
    success(`Downloaded ${items.length} images as ZIP`);
  };

  const clearItems = () => {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setItems([]);
  };

  const handleGenerateFaviconPack = async () => {
    setIsGeneratingPack(true);
    try {
      let sourceBitmap: ImageBitmap;
      if (brandFile) {
        sourceBitmap = await createImageBitmap(brandFile);
      } else {
        // Synthesize a crisp default icon canvas if user clicks generate without uploading
        const fallback = document.createElement('canvas');
        fallback.width = 512;
        fallback.height = 512;
        const fctx = fallback.getContext('2d')!;
        fctx.fillStyle = '#10b981';
        fctx.fillRect(0, 0, 512, 512);
        fctx.fillStyle = '#09090b';
        fctx.font = 'bold 260px ui-sans-serif, system-ui, sans-serif';
        fctx.textAlign = 'center';
        fctx.textBaseline = 'middle';
        fctx.fillText(ogTitle.trim().slice(0, 2).toUpperCase() || 'LF', 256, 270);
        sourceBitmap = await createImageBitmap(fallback);
      }

      const zip = new JSZip();
      const iconSizes = [
        { size: 16, name: 'favicon-16x16.png' },
        { size: 32, name: 'favicon-32x32.png' },
        { size: 180, name: 'apple-touch-icon.png' },
        { size: 192, name: 'icon-192.png' },
        { size: 512, name: 'icon-512.png' },
      ];

      const icoInputs: Array<{ size: number; blob: Blob }> = [];
      for (const spec of iconSizes) {
        const c = await renderScaledCanvas(sourceBitmap, spec.size, spec.size);
        const blob = await canvasToBlob(c, 'image/png', 1);
        zip.file(spec.name, blob);
        if (spec.size === 16 || spec.size === 32) {
          icoInputs.push({ size: spec.size, blob });
        }
      }

      const icoBlob = await buildIcoFromPngBlobs(icoInputs);
      zip.file('favicon.ico', icoBlob);

      // Generate 1200x630 Open Graph social card
      const ogCanvas = document.createElement('canvas');
      ogCanvas.width = 1200;
      ogCanvas.height = 630;
      const ctx = ogCanvas.getContext('2d')!;
      ctx.fillStyle = ogBgHex;
      ctx.fillRect(0, 0, 1200, 630);

      // Subtle emerald glow accent
      const grad = ctx.createRadialGradient(960, 120, 40, 960, 120, 460);
      grad.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1200, 630);

      // Draw brand icon on left
      ctx.drawImage(sourceBitmap, 92, 195, 180, 180);

      // Draw title & subtitle
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 58px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(ogTitle.slice(0, 32), 320, 280);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '30px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(ogSubtitle.slice(0, 56), 320, 345);

      const ogBlob = await canvasToBlob(ogCanvas, 'image/png', 0.95);
      zip.file('og-image.png', ogBlob);

      // Include site.webmanifest
      const manifest = JSON.stringify(
        {
          name: ogTitle,
          short_name: ogTitle.slice(0, 16),
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
          theme_color: ogBgHex,
          background_color: ogBgHex,
          display: 'standalone',
        },
        null,
        2
      );
      zip.file('site.webmanifest', manifest);
      sourceBitmap.close();

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadFile(zipBlob, 'favicon-and-og-pack.zip', 'application/zip');
      success('Generated Favicon & OG Pack (.zip)', 'Includes favicon.ico, PWA PNGs, og-image.png & manifest.');
    } catch (err) {
      error('Pack generation failed', err instanceof Error ? err.message : 'Unable to generate pack.');
    } finally {
      setIsGeneratingPack(false);
    }
  };

  const headTagsSnippet = `<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="manifest" href="/site.webmanifest" />
<meta property="og:title" content="${ogTitle}" />
<meta property="og:description" content="${ogSubtitle}" />
<meta property="og:image" content="/og-image.png" />`;

  const totalOrig = items.reduce((s, i) => s + i.originalSize, 0);
  const totalOut = items.reduce((s, i) => s + i.outputSize, 0);
  const totalSavedPct = totalOrig > 0 ? (((totalOrig - totalOut) / totalOrig) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setActiveTab('compress')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              activeTab === 'compress'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Bulk Compressor &amp; Converter</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('favicon')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              activeTab === 'favicon'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Favicon &amp; OG Pack Generator</span>
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Auto-strips EXIF &amp; GPS metadata via Canvas</span>
        </span>
      </div>

      {activeTab === 'compress' ? (
        <div className="space-y-4">
          {/* Compression Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-slate-600 dark:text-zinc-300">
                <span>Format:</span>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ImageFormat)}
                  className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="image/webp">WebP (Recommended)</option>
                  <option value="image/avif">AVIF (Next-Gen)</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG (Lossless)</option>
                </select>
              </label>

              {format !== 'image/png' && (
                <label className="flex items-center gap-2 font-mono text-slate-600 dark:text-zinc-300">
                  <span>Quality: {quality}%</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-28 accent-emerald-500"
                  />
                </label>
              )}

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={enableResize}
                  onChange={(e) => setEnableResize(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Max width:</span>
                <input
                  type="number"
                  min={64}
                  max={8192}
                  disabled={!enableResize}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Math.max(64, Number(e.target.value) || 1920))}
                  className="w-20 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-950"
                />
                <span>px</span>
              </label>
            </div>

            {items.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatBytes(totalOrig)} → {formatBytes(totalOut)} ({totalSavedPct}% saved)
                </span>
                <button
                  type="button"
                  onClick={handleDownloadAllZip}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 font-medium text-white hover:bg-emerald-500"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>Download All (.zip)</span>
                </button>
                <button
                  type="button"
                  onClick={clearItems}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-rose-500 dark:border-zinc-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <Dropzone
            multiple
            compact={items.length > 0}
            accept="image/*"
            disabled={isProcessing}
            onFilesSelected={handleBulkConvert}
            title={
              isProcessing
                ? 'Compressing images locally...'
                : 'Drop PNG, JPG, WebP, or SVG images for instant local conversion'
            }
            description="Bulk converts, resizes, and strips EXIF metadata strictly inside your browser."
          />

          {items.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const deltaPct =
                  item.originalSize > 0
                    ? (((item.originalSize - item.outputSize) / item.originalSize) * 100).toFixed(1)
                    : '0.0';
                return (
                  <div
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70"
                  >
                    <div className="flex h-36 items-center justify-center bg-[radial-gradient(#94a3b833_1px,transparent_1px)] [background-size:12px_12px] p-2">
                      <img
                        src={item.previewUrl}
                        alt={item.outputName}
                        className="max-h-full max-w-full rounded object-contain"
                      />
                    </div>
                    <div className="space-y-2 border-t border-slate-200 p-3 text-xs dark:border-zinc-800">
                      <p className="truncate font-mono font-semibold text-slate-900 dark:text-zinc-100">
                        {item.outputName}
                      </p>
                      <div className="flex items-center justify-between font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        <span>
                          {item.width}×{item.height}
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {formatBytes(item.originalSize)} → {formatBytes(item.outputSize)} ({deltaPct}%)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadFile(item.blob, item.outputName, item.actualMime)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Favicon & OG Pack Tab */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <Dropzone
              multiple={false}
              compact
              accept="image/*"
              onFilesSelected={(files) => {
                if (files[0]) {
                  setBrandFile(files[0]);
                  success(`Loaded brand icon: ${files[0].name}`);
                }
              }}
              title={
                brandFile
                  ? `Logo loaded: ${brandFile.name} (click to replace)`
                  : 'Drop a square brand logo (PNG/SVG/JPG) — optional'
              }
              description="Generates favicon.ico (16+32px), Apple Touch 180px, PWA 192/512px, and 1200×630 OG card."
            />

            <PaneCard title="OG Social Card & Manifest Metadata">
              <div className="space-y-3 p-4 text-xs">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">Site Title</span>
                  <input
                    type="text"
                    value={ogTitle}
                    onChange={(e) => setOgTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    OG Subtitle / Tagline
                  </span>
                  <input
                    type="text"
                    value={ogSubtitle}
                    onChange={(e) => setOgSubtitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Card Background:
                  </span>
                  <input
                    type="color"
                    value={ogBgHex}
                    onChange={(e) => setOgBgHex(e.target.value)}
                    className="h-8 w-10 cursor-pointer rounded border border-slate-200 dark:border-zinc-700"
                  />
                  <span className="font-mono text-slate-500">{ogBgHex}</span>
                </label>

                <button
                  type="button"
                  disabled={isGeneratingPack}
                  onClick={handleGenerateFaviconPack}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {isGeneratingPack ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>Generate &amp; Download Favicon + OG Pack (.zip)</span>
                </button>
              </div>
            </PaneCard>
          </div>

          <div className="lg:col-span-6">
            <PaneCard
              title="Pack Contents & HTML <head> Tags"
              className="h-full"
              actions={<CopyButton value={headTagsSnippet} label="Copy <head> HTML" />}
            >
              <div className="space-y-4 p-4 text-xs">
                <ul className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                  {[
                    'favicon.ico (16px + 32px)',
                    'favicon-16x16.png',
                    'favicon-32x32.png',
                    'apple-touch-icon.png (180px)',
                    'icon-192.png (PWA)',
                    'icon-512.png (PWA)',
                    'og-image.png (1200×630)',
                    'site.webmanifest',
                  ].map((f) => (
                    <li
                      key={f}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span className="truncate">{f}</span>
                    </li>
                  ))}
                </ul>

                <div>
                  <p className="mb-1.5 font-medium text-slate-600 dark:text-zinc-400">
                    Paste into your <code className="font-mono">index.html &lt;head&gt;</code>:
                  </p>
                  <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    {headTagsSnippet}
                  </pre>
                </div>
              </div>
            </PaneCard>
          </div>
        </div>
      )}
    </div>
  );
}
