import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode,
  Info,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';

type InstructionFormat = 'CLAUDE.md' | 'AGENTS.md' | '.cursorrules' | 'SKILL.md';

interface BuilderConfig {
  projectName: string;
  description: string;
  stack: string;
  devCommand: string;
  buildCommand: string;
  testCommand: string;
  lintCommand: string;
  architectureNotes: string;
  alwaysRules: string;
  neverRules: string;
}

interface StackPreset {
  id: string;
  label: string;
  config: BuilderConfig;
}

const PRESETS: StackPreset[] = [
  {
    id: 'react-vite-ts',
    label: 'React + Vite + TS',
    config: {
      projectName: 'web-super-app',
      description: 'Zero-backend client-side React + TypeScript SPA with Tailwind CSS and Web Workers.',
      stack: 'React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Zustand',
      devCommand: 'npm run dev',
      buildCommand: 'npm run build',
      testCommand: 'npm run typecheck',
      lintCommand: 'npx eslint src',
      architectureNotes:
        '- `src/app/`: Shell layout, routing, and command palette.\n- `src/registry/`: Central lazy-loaded ToolRegistry.\n- `src/tools/`: Self-contained feature modules loaded via dynamic `import()`.\n- `src/workers/`: Dedicated Web Workers for CPU-heavy parsing.',
      alwaysRules:
        '- Run `npm run build` after changes to verify strict TypeScript and Vite bundling.\n- Keep heavy parsers and WASM inside lazy-loaded modules or Web Workers.\n- Use semantic HTML and keyboard-accessible interactive controls.',
      neverRules:
        '- Never send user files, logs, or secrets to any external endpoint.\n- Never use `any` where a discriminated union or generic fits.\n- Never store sensitive user payloads in `localStorage`.',
    },
  },
  {
    id: 'nextjs-prisma',
    label: 'Next.js + Prisma',
    config: {
      projectName: 'saas-platform',
      description: 'Full-stack Next.js App Router application with PostgreSQL, Prisma ORM, and Zod.',
      stack: 'Next.js 15 (App Router), TypeScript, Prisma, PostgreSQL, Zod, Tailwind CSS',
      devCommand: 'pnpm dev',
      buildCommand: 'pnpm build',
      testCommand: 'pnpm test',
      lintCommand: 'pnpm lint',
      architectureNotes:
        '- `app/`: Server Components by default; opt into `"use client"` only at leaf interactive components.\n- `lib/actions/`: Validated Server Actions with Zod input parsing.\n- `prisma/schema.prisma`: Single source of truth for database schema.',
      alwaysRules:
        '- Validate all external inputs and Server Action payloads with Zod.\n- Enforce auth and tenant ownership checks inside every data-access helper.\n- Revalidate paths/tags explicitly after mutations.',
      neverRules:
        '- Never import server-only DB clients into `"use client"` modules.\n- Never interpolate untrusted input into raw SQL queries.\n- Never commit `.env` files or production connection strings.',
    },
  },
  {
    id: 'python-fastapi',
    label: 'Python + FastAPI',
    config: {
      projectName: 'agent-api-service',
      description: 'Async Python FastAPI service with Pydantic v2 models, SQLAlchemy, and Pytest.',
      stack: 'Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Ruff, Pytest',
      devCommand: 'uv run uvicorn app.main:app --reload',
      buildCommand: 'uv sync --frozen',
      testCommand: 'uv run pytest -q',
      lintCommand: 'uv run ruff check . && uv run mypy app',
      architectureNotes:
        '- `app/routers/`: Thin HTTP routes delegating business logic to services.\n- `app/schemas/`: Pydantic v2 request/response DTOs.\n- `app/services/`: Pure domain logic and repository coordination.',
      alwaysRules:
        '- Use explicit type annotations on all public functions and async endpoints.\n- Run `uv run pytest -q` and `uv run ruff check .` before finishing.\n- Use structured logging with correlation IDs.',
      neverRules:
        '- Never perform blocking I/O inside `async def` route handlers.\n- Never catch bare `Exception` without logging or re-raising.\n- Never hardcode credentials or API tokens.',
    },
  },
  {
    id: 'rust-cli',
    label: 'Rust CLI / WASM',
    config: {
      projectName: 'fast-local-cli',
      description: 'High-performance Rust CLI and WebAssembly library compiled with Cargo.',
      stack: 'Rust 2024 Edition, Cargo, Clap, Serde, Tokio, wasm-bindgen',
      devCommand: 'cargo run -- --help',
      buildCommand: 'cargo build --release',
      testCommand: 'cargo test',
      lintCommand: 'cargo clippy --all-targets -- -D warnings && cargo fmt --check',
      architectureNotes:
        '- `src/lib.rs`: Pure, testable core library independent of CLI/WASM bindings.\n- `src/main.rs`: Minimal CLI entry point parsing arguments via Clap.\n- `benches/`: Criterion benchmarks for hot loops.',
      alwaysRules:
        '- Propagate errors cleanly using `thiserror` (library) or `anyhow` (binary).\n- Run `cargo clippy` with `-D warnings` and `cargo test` after edits.\n- Prefer zero-copy `&str` / `&[u8]` slices in parsing hot paths.',
      neverRules:
        '- Never call `.unwrap()` or `.expect()` on untrusted user input.\n- Never introduce `unsafe` blocks without a documented `// SAFETY:` invariant.',
    },
  },
];

interface LintIssue {
  severity: 'error' | 'warning' | 'tip';
  rule: string;
  message: string;
}

function buildMarkdown(format: InstructionFormat, cfg: BuilderConfig): string {
  const slug = cfg.projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'custom-skill';

  if (format === 'SKILL.md') {
    return `---
name: ${slug}
description: ${cfg.description}
---

# ${cfg.projectName} Skill

## Tech Stack
${cfg.stack}

## Verification Commands
- Dev: \`${cfg.devCommand}\`
- Build: \`${cfg.buildCommand}\`
- Test: \`${cfg.testCommand}\`
- Lint: \`${cfg.lintCommand}\`

## Architecture & Layout
${cfg.architectureNotes}

## Procedure & Guardrails

### Always
${cfg.alwaysRules}

### Never
${cfg.neverRules}
`;
  }

  if (format === '.cursorrules') {
    return `# Cursor Rules — ${cfg.projectName}
# ${cfg.description}

Stack: ${cfg.stack}

Commands:
- Dev: ${cfg.devCommand}
- Build: ${cfg.buildCommand}
- Test: ${cfg.testCommand}
- Lint: ${cfg.lintCommand}

Architecture:
${cfg.architectureNotes}

Always:
${cfg.alwaysRules}

Never:
${cfg.neverRules}
`;
  }

  const title = format === 'CLAUDE.md' ? `CLAUDE.md — ${cfg.projectName}` : `AGENTS.md — ${cfg.projectName}`;
  return `# ${title}

> ${cfg.description}

## Tech Stack
${cfg.stack}

## Essential Commands
\`\`\`bash
# Start local dev server
${cfg.devCommand}

# Production build & type check
${cfg.buildCommand}

# Run tests
${cfg.testCommand}

# Lint & formatting
${cfg.lintCommand}
\`\`\`

## Repository Architecture
${cfg.architectureNotes}

## Coding Standards (Always)
${cfg.alwaysRules}

## Hard Constraints (Never)
${cfg.neverRules}
`;
}

function lintInstructionFile(content: string, format: InstructionFormat): {
  score: number;
  estTokens: number;
  issues: LintIssue[];
} {
  const issues: LintIssue[] = [];
  const trimmed = content.trim();
  const estTokens = Math.ceil(trimmed.length / 3.8);

  if (!trimmed) {
    return {
      score: 0,
      estTokens: 0,
      issues: [{ severity: 'error', rule: 'empty', message: 'Instruction file is empty.' }],
    };
  }

  // Format-specific validation
  if (format === 'SKILL.md') {
    const frontmatter = trimmed.match(/^---\n([\s\S]*?)\n---/);
    if (!frontmatter) {
      issues.push({
        severity: 'error',
        rule: 'skill-frontmatter',
        message: 'SKILL.md requires YAML frontmatter (`---`) at the top with `name` and `description`.',
      });
    } else {
      const fm = frontmatter[1];
      if (!/^name:\s*\S+/m.test(fm)) {
        issues.push({
          severity: 'error',
          rule: 'skill-name',
          message: 'YAML frontmatter is missing a `name:` field.',
        });
      }
      if (!/^description:\s*\S+/m.test(fm)) {
        issues.push({
          severity: 'error',
          rule: 'skill-description',
          message: 'YAML frontmatter is missing a `description:` field for agent discovery.',
        });
      }
    }
  } else if (format === 'CLAUDE.md' || format === 'AGENTS.md') {
    if (!/^#{1,3}\s+/m.test(trimmed)) {
      issues.push({
        severity: 'warning',
        rule: 'missing-headings',
        message: `Add clear Markdown headings (\`##\`) so models can scan ${format} sections quickly.`,
      });
    }
  }

  // Context budget check
  if (estTokens > 2500) {
    issues.push({
      severity: 'warning',
      rule: 'token-bloat',
      message: `Estimated ~${estTokens.toLocaleString()} tokens. Consider trimming or splitting into linked skills so it doesn't bloat every turn.`,
    });
  } else if (estTokens < 40) {
    issues.push({
      severity: 'warning',
      rule: 'too-short',
      message: 'File is very short; consider adding build/test commands and key constraints.',
    });
  }

  // Verification command check
  if (!/(npm run|pnpm|yarn|pytest|cargo|go test|make |uv run|eslint|tsc)/i.test(trimmed)) {
    issues.push({
      severity: 'warning',
      rule: 'missing-commands',
      message: 'No runnable build, test, or lint commands detected. Agents perform much better when given exact verification commands.',
    });
  }

  // Negative constraints / boundaries check
  if (!/\b(never|do not|don't|avoid|must not|forbid)\b/i.test(trimmed)) {
    issues.push({
      severity: 'tip',
      rule: 'no-guardrails',
      message: 'Consider adding explicit "Never / Hard Constraints" rules to prevent common agent mistakes.',
    });
  }

  // Vague filler phrases
  const vagueMatch = trimmed.match(
    /\b(write clean code|follow best practices|be careful|make it good|high quality code)\b/i
  );
  if (vagueMatch) {
    issues.push({
      severity: 'tip',
      rule: 'vague-directive',
      message: `Found vague directive "${vagueMatch[0]}". Replace with concrete, verifiable rules or linter commands.`,
    });
  }

  // Accidental secret check
  if (/\b(?:sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,})\b/.test(trimmed)) {
    issues.push({
      severity: 'error',
      rule: 'secret-leak',
      message: 'Potential API key or credential detected! Remove secrets from instruction files immediately.',
    });
  }

  let score = 100;
  for (const issue of issues) {
    if (issue.severity === 'error') score -= 30;
    else if (issue.severity === 'warning') score -= 14;
    else score -= 6;
  }

  return {
    score: Math.max(0, score),
    estTokens,
    issues,
  };
}

export default function InstructionBuilder() {
  const [format, setFormat] = useState<InstructionFormat>('CLAUDE.md');
  const [mode, setMode] = useState<'builder' | 'raw'>('builder');
  const [config, setConfig] = useState<BuilderConfig>(PRESETS[0].config);
  const [rawContent, setRawContent] = useState<string>(() =>
    buildMarkdown('CLAUDE.md', PRESETS[0].config)
  );

  const generatedContent = useMemo(() => buildMarkdown(format, config), [format, config]);
  const activeContent = mode === 'builder' ? generatedContent : rawContent;

  const lint = useMemo(
    () => lintInstructionFile(activeContent, format),
    [activeContent, format]
  );

  const applyPreset = (preset: StackPreset) => {
    setConfig(preset.config);
    setRawContent(buildMarkdown(format, preset.config));
  };

  const handleFormatChange = (nextFormat: InstructionFormat) => {
    setFormat(nextFormat);
    if (mode === 'builder') {
      setRawContent(buildMarkdown(nextFormat, config));
    }
  };

  const switchToRaw = () => {
    setRawContent(generatedContent);
    setMode('raw');
  };

  const updateField = <K extends keyof BuilderConfig>(key: K, value: BuilderConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-4">
      {/* Top Format, Mode & Stack Preset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {(['CLAUDE.md', 'AGENTS.md', '.cursorrules', 'SKILL.md'] as InstructionFormat[]).map(
              (fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleFormatChange(fmt)}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 font-mono text-xs font-medium transition-colors',
                    format === fmt
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  )}
                >
                  {fmt}
                </button>
              )
            )}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setMode('builder')}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                mode === 'builder'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-slate-500 dark:text-zinc-400'
              )}
            >
              Visual Builder
            </button>
            <button
              type="button"
              onClick={switchToRaw}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                mode === 'raw'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-slate-500 dark:text-zinc-400'
              )}
            >
              Raw Lint Editor
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
            Presets:
          </span>
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Visual Builder OR Raw Input */}
        <div className="lg:col-span-6">
          {mode === 'builder' ? (
            <PaneCard
              title="Instruction Builder Form"
              subtitle={format}
              className="min-h-[560px]"
            >
              <div className="space-y-3.5 p-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">
                      Project / Skill Name
                    </span>
                    <input
                      type="text"
                      value={config.projectName}
                      onChange={(e) => updateField('projectName', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">
                      Tech Stack
                    </span>
                    <input
                      type="text"
                      value={config.stack}
                      onChange={(e) => updateField('stack', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Description / Trigger Scope
                  </span>
                  <input
                    type="text"
                    value={config.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">Dev Cmd</span>
                    <input
                      type="text"
                      value={config.devCommand}
                      onChange={(e) => updateField('devCommand', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">Build Cmd</span>
                    <input
                      type="text"
                      value={config.buildCommand}
                      onChange={(e) => updateField('buildCommand', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">Test Cmd</span>
                    <input
                      type="text"
                      value={config.testCommand}
                      onChange={(e) => updateField('testCommand', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">Lint Cmd</span>
                    <input
                      type="text"
                      value={config.lintCommand}
                      onChange={(e) => updateField('lintCommand', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Architecture &amp; Folder Map
                  </span>
                  <textarea
                    rows={4}
                    value={config.architectureNotes}
                    onChange={(e) => updateField('architectureNotes', e.target.value)}
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Always (Positive Rules)
                  </span>
                  <textarea
                    rows={3}
                    value={config.alwaysRules}
                    onChange={(e) => updateField('alwaysRules', e.target.value)}
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Never (Hard Guardrails)
                  </span>
                  <textarea
                    rows={3}
                    value={config.neverRules}
                    onChange={(e) => updateField('neverRules', e.target.value)}
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  />
                </label>
              </div>
            </PaneCard>
          ) : (
            <PaneCard
              title={`Paste or Edit ${format}`}
              subtitle="live linter"
              className="min-h-[560px]"
              footer={
                <>
                  <span>{rawContent.split('\n').length} lines</span>
                  <span>~{lint.estTokens.toLocaleString()} tokens</span>
                </>
              }
            >
              <textarea
                value={rawContent}
                onChange={(e) => setRawContent(e.target.value)}
                placeholder={`Paste an existing ${format} file here to lint and refine it...`}
                spellCheck={false}
                className="h-full min-h-[480px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
              />
            </PaneCard>
          )}
        </div>

        {/* Right: Generated File Preview + Linter Report */}
        <div className="flex flex-col gap-4 lg:col-span-6">
          {/* Linter Score Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                  Instruction Linter ({format})
                </h3>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs">
                <span className="text-slate-500 dark:text-zinc-400">
                  ~{lint.estTokens.toLocaleString()} tok
                </span>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-semibold',
                    lint.score >= 85
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : lint.score >= 60
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                  )}
                >
                  Score: {lint.score}/100
                </span>
              </div>
            </div>

            {lint.issues.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>All lint checks passed — concise, actionable, and secret-free.</span>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {lint.issues.map((issue, idx) => (
                  <li
                    key={`${issue.rule}-${idx}`}
                    className={cn(
                      'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs',
                      issue.severity === 'error' &&
                        'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                      issue.severity === 'warning' &&
                        'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300',
                      issue.severity === 'tip' &&
                        'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    )}
                  >
                    {issue.severity === 'error' ? (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : issue.severity === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <div>
                      <span className="font-mono text-[10px] font-semibold uppercase opacity-80">
                        [{issue.rule}]
                      </span>{' '}
                      <span>{issue.message}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Output Preview */}
          <PaneCard
            title={`Output: ${format}`}
            subtitle="ready to save at repo root"
            className="flex-1 min-h-[380px]"
            actions={
              <>
                <CopyButton value={activeContent} toastMessage={`Copied ${format}`} />
                <DownloadButton
                  content={activeContent}
                  filename={format}
                  mimeType="text/markdown;charset=utf-8"
                  label="Download"
                />
              </>
            }
            footer={
              <>
                <span className="inline-flex items-center gap-1">
                  <FileCode className="h-3 w-3" />
                  {format}
                </span>
                <span>{activeContent.length.toLocaleString()} chars</span>
              </>
            }
          >
            <textarea
              readOnly
              value={activeContent}
              spellCheck={false}
              className="h-full min-h-[300px] w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>
      </div>
    </div>
  );
}
