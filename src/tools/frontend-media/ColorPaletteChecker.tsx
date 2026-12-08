import { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, XCircle } from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

interface OKLCH {
  l: number;
  c: number;
  h: number;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function parseHex(raw: string): RGB | null {
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function rgbToHex({ r, g, b }: RGB): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h *= 60;
  }

  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = clamp01(c);
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

// Exact Björn Ottosson sRGB <-> OKLab <-> OKLCH conversions
function rgbToOklch({ r, g, b }: RGB): OKLCH {
  const lr = srgbToLinear(r / 255);
  const lg = srgbToLinear(g / 255);
  const lb = srgbToLinear(b / 255);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bVal = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + bVal * bVal);
  let H = (Math.atan2(bVal, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return {
    l: Number(L.toFixed(4)),
    c: Number(C.toFixed(4)),
    h: Number((C < 0.0002 ? 0 : H).toFixed(2)),
  };
}

function oklchToRgb({ l, c, h }: OKLCH): RGB {
  const hr = (h * Math.PI) / 180;
  const a = c * Math.cos(hr);
  const bVal = c * Math.sin(hr);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * bVal;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * bVal;
  const s_ = l - 0.0894841775 * a - 1.291485548 * bVal;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const lr = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const lg = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const lb = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return {
    r: Math.round(linearToSrgb(lr) * 255),
    g: Math.round(linearToSrgb(lg) * 255),
    b: Math.round(linearToSrgb(lb) * 255),
  };
}

function relativeLuminance({ r, g, b }: RGB): number {
  return (
    0.2126 * srgbToLinear(r / 255) +
    0.7152 * srgbToLinear(g / 255) +
    0.0722 * srgbToLinear(b / 255)
  );
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const SHADE_STOPS: Array<{ stop: number; targetL: number; chromaScale: number }> = [
  { stop: 50, targetL: 0.975, chromaScale: 0.16 },
  { stop: 100, targetL: 0.94, chromaScale: 0.32 },
  { stop: 200, targetL: 0.875, chromaScale: 0.52 },
  { stop: 300, targetL: 0.79, chromaScale: 0.74 },
  { stop: 400, targetL: 0.7, chromaScale: 0.92 },
  { stop: 500, targetL: 0.61, chromaScale: 1.0 },
  { stop: 600, targetL: 0.52, chromaScale: 0.96 },
  { stop: 700, targetL: 0.44, chromaScale: 0.86 },
  { stop: 800, targetL: 0.36, chromaScale: 0.72 },
  { stop: 900, targetL: 0.28, chromaScale: 0.56 },
  { stop: 950, targetL: 0.2, chromaScale: 0.42 },
];

export default function ColorPaletteChecker() {
  const [brandHex, setBrandHex] = useState('#10b981');
  const [tokenName, setTokenName] = useState('brand');
  const [fgHex, setFgHex] = useState('#f8fafc');
  const [bgHex, setBgHex] = useState('#09090b');

  const brandRgb = useMemo(() => parseHex(brandHex) ?? { r: 16, g: 185, b: 129 }, [brandHex]);
  const brandHsl = useMemo(() => rgbToHsl(brandRgb), [brandRgb]);
  const brandOklch = useMemo(() => rgbToOklch(brandRgb), [brandRgb]);

  const fgRgb = useMemo(() => parseHex(fgHex) ?? { r: 248, g: 250, b: 252 }, [fgHex]);
  const bgRgb = useMemo(() => parseHex(bgHex) ?? { r: 9, g: 9, b: 11 }, [bgHex]);
  const ratio = useMemo(() => contrastRatio(fgRgb, bgRgb), [fgRgb, bgRgb]);

  const shades = useMemo(() => {
    const baseC = Math.max(0.015, brandOklch.c);
    return SHADE_STOPS.map(({ stop, targetL, chromaScale }) => {
      const lch: OKLCH = {
        l: targetL,
        c: Number((baseC * chromaScale).toFixed(4)),
        h: brandOklch.h,
      };
      const rgb = oklchToRgb(lch);
      const hex = rgbToHex(rgb);
      const onLight = contrastRatio(rgb, { r: 255, g: 255, b: 255 });
      const onDark = contrastRatio(rgb, { r: 9, g: 9, b: 11 });
      return {
        stop,
        hex,
        oklchCss: `oklch(${(lch.l * 100).toFixed(1)}% ${lch.c.toFixed(3)} ${lch.h.toFixed(1)})`,
        textClass: onLight >= onDark ? 'text-white' : 'text-zinc-950',
      };
    });
  }, [brandOklch]);

  const cssThemeExport = useMemo(() => {
    const slug = tokenName.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'brand';
    return [
      `@theme {`,
      ...shades.map((s) => `  --color-${slug}-${s.stop}: ${s.hex}; /* ${s.oklchCss} */`),
      `}`,
    ].join('\n');
  }, [shades, tokenName]);

  const formattedValues = [
    ['HEX', rgbToHex(brandRgb).toUpperCase()],
    ['RGB', `rgb(${brandRgb.r}, ${brandRgb.g}, ${brandRgb.b})`],
    ['HSL', `hsl(${brandHsl.h}deg ${brandHsl.s}% ${brandHsl.l}%)`],
    [
      'OKLCH',
      `oklch(${(brandOklch.l * 100).toFixed(2)}% ${brandOklch.c.toFixed(4)} ${brandOklch.h.toFixed(1)})`,
    ],
  ];

  const wcagChecks = [
    { label: 'Normal Text AA (≥ 4.5:1)', pass: ratio >= 4.5 },
    { label: 'Normal Text AAA (≥ 7.0:1)', pass: ratio >= 7.0 },
    { label: 'Large Text AA (≥ 3.0:1)', pass: ratio >= 3.0 },
    { label: 'Large Text AAA (≥ 4.5:1)', pass: ratio >= 4.5 },
    { label: 'UI Components & Icons AA (≥ 3.0:1)', pass: ratio >= 3.0 },
  ];

  return (
    <div className="space-y-5">
      {/* Section 1: Color Format Converter + Tailwind OKLCH Shade Scale */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <PaneCard title="Color Space Converter" subtitle="HEX / RGB / HSL / OKLCH" className="h-full">
            <div className="space-y-4 p-4 text-xs">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Pick brand color"
                  value={rgbToHex(brandRgb)}
                  onChange={(e) => setBrandHex(e.target.value)}
                  className="h-12 w-14 cursor-pointer rounded-xl border border-slate-200 bg-transparent p-0.5 dark:border-zinc-700"
                />
                <div className="flex-1 space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    Base HEX Color
                  </label>
                  <input
                    type="text"
                    value={brandHex}
                    onChange={(e) => setBrandHex(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div className="w-28 space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    Token Name
                  </label>
                  <input
                    type="text"
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-zinc-800 dark:border-zinc-800">
                {formattedValues.map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="w-14 font-mono text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                      {label}
                    </span>
                    <span className="flex-1 truncate font-mono text-xs text-slate-900 dark:text-zinc-100">
                      {val}
                    </span>
                    <CopyButton value={val} variant="ghost" label="Copy" />
                  </div>
                ))}
              </div>
            </div>
          </PaneCard>
        </div>

        {/* Tailwind 50-950 Perceptual OKLCH Shade Scale */}
        <div className="lg:col-span-7">
          <PaneCard
            title="Tailwind Shade Generator (50 → 950 OKLCH)"
            subtitle="click swatch to test contrast"
            className="h-full"
            actions={
              <>
                <CopyButton value={cssThemeExport} label="Copy @theme CSS" />
                <DownloadButton
                  content={cssThemeExport}
                  filename={`${tokenName || 'brand'}-palette.css`}
                  mimeType="text/css;charset=utf-8"
                  label=".css"
                />
              </>
            }
          >
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
                {shades.map((s) => (
                  <button
                    key={s.stop}
                    type="button"
                    onClick={() => setBgHex(s.hex)}
                    style={{ backgroundColor: s.hex }}
                    title={`Click to set as WCAG background (${s.hex})`}
                    className={cn(
                      'flex h-20 flex-col items-center justify-between rounded-xl border border-black/10 p-1.5 font-mono transition-transform hover:scale-105',
                      s.textClass
                    )}
                  >
                    <span className="text-[10px] font-bold">{s.stop}</span>
                    <span className="text-[9px] uppercase opacity-90">{s.hex}</span>
                  </button>
                ))}
              </div>

              <pre className="max-h-40 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                {cssThemeExport}
              </pre>
            </div>
          </PaneCard>
        </div>
      </div>

      {/* Section 2: WCAG AA / AAA Contrast Checker */}
      <PaneCard
        title="WCAG 2.1 Contrast Checker"
        subtitle={`Ratio ${ratio.toFixed(2)} : 1`}
        actions={
          <button
            type="button"
            onClick={() => {
              setFgHex(bgHex);
              setBgHex(fgHex);
            }}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Swap FG / BG</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
          {/* Controls & Ratio Score */}
          <div className="space-y-4 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-slate-600 dark:text-zinc-400">
                  Foreground (Text)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={rgbToHex(fgRgb)}
                    onChange={(e) => setFgHex(e.target.value)}
                    className="h-9 w-10 cursor-pointer rounded-lg border border-slate-200 dark:border-zinc-700"
                  />
                  <input
                    type="text"
                    value={fgHex}
                    onChange={(e) => setFgHex(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-600 dark:text-zinc-400">
                  Background
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={rgbToHex(bgRgb)}
                    onChange={(e) => setBgHex(e.target.value)}
                    className="h-9 w-10 cursor-pointer rounded-lg border border-slate-200 dark:border-zinc-700"
                  />
                  <input
                    type="text"
                    value={bgHex}
                    onChange={(e) => setBgHex(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-baseline justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                Contrast Ratio
              </span>
              <span
                className={cn(
                  'font-mono text-2xl font-bold',
                  ratio >= 7
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : ratio >= 4.5
                      ? 'text-sky-600 dark:text-sky-400'
                      : ratio >= 3
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {ratio.toFixed(2)} : 1
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              {wcagChecks.map((check) => (
                <div
                  key={check.label}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-1.5 dark:border-zinc-800/80"
                >
                  <span className="text-slate-700 dark:text-zinc-300">{check.label}</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold',
                      check.pass
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    )}
                  >
                    {check.pass ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> PASS
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3 w-3" /> FAIL
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Live Sample UI Card */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <div
              style={{ backgroundColor: rgbToHex(bgRgb), color: rgbToHex(fgRgb) }}
              className="rounded-2xl border border-slate-300/40 p-6 shadow-sm"
            >
              <p className="font-mono text-xs uppercase tracking-widest opacity-80">
                Live Accessibility Specimen
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-tight">
                Accessible interfaces ship faster.
              </h3>
              <p className="mt-2 text-sm leading-relaxed opacity-90">
                Body text (14px–16px) requires at least a <strong>4.5:1</strong> contrast ratio for
                WCAG AA compliance and <strong>7.0:1</strong> for AAA. Large headings (≥ 18pt or
                14pt bold) require <strong>3.0:1</strong> for AA.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span
                  style={{
                    borderColor: rgbToHex(fgRgb),
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                >
                  Outlined Button Specimen
                </span>
                <span className="font-mono text-xs opacity-75">
                  FG {rgbToHex(fgRgb).toUpperCase()} on BG {rgbToHex(bgRgb).toUpperCase()}
                </span>
              </div>
            </div>
          </div>
        </div>
      </PaneCard>
    </div>
  );
}
