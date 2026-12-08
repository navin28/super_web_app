import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CopyButton, DownloadButton, SplitPaneEditor, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { calculateShannonEntropy } from '@/lib/entropy';

// Assembled at runtime with clearly synthetic demo values so source code never contains secret literals
const SAMPLE_SENSITIVE_LOG = [
  '# Production .env & crash log snippet (synthetic demo values)',
  `OPENAI_API_KEY=${['sk', 'proj', 'DemoKey9kLmN3pQrStUvWxYz0123456789AbCdEfGhIjKlMn'].join('-')}`,
  `ANTHROPIC_API_KEY=${['sk', 'ant', 'api03', 'DemoKey9876543210AbCdEfGhIjKlMnOpQrStUvWxYz01'].join('-')}`,
  `AWS_ACCESS_KEY_ID=${'AKIA' + 'IOSFODNN7EXAMPLE'}`,
  `AWS_SECRET_ACCESS_KEY=${'wJalrXUtnFEMI' + '/K7MDENG/bPxRfiCYEXAMPLEKEY'}`,
  `DATABASE_URL=${'postgres' + '://admin:DemoPass99@db.internal.acme.io:5432/prod_db'}`,
  `STRIPE_SECRET=${['sk', 'test', '51Demo92kLmNpQrStUvWxYz0123456789ab'].join('_')}`,
  `WEBHOOK_SIGNING_SECRET=${['whsec', 'demo9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d'].join('_')}`,
  '',
  '[2026-12-08T09:42:11Z] ERROR auth.verify failed for user alice.chen@acme-corp.io from 203.0.113.42',
  `Authorization: Bearer ${['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiJ1c3JfODkyMSIsImVtYWlsIjoiYWxpY2UuY2hlbkBhY21lLWNvcnAuaW8iLCJpYXQiOjE3MzM2MjA5MzF9', 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'].join('.')}`,
  'Retry failed for alice.chen@acme-corp.io on host 10.24.18.9',
].join('\n');

const SAMPLE_AI_RESPONSE = `Here is the fixed database & auth initialization snippet using your placeholders:

\`\`\`ts
export const config = {
  openaiKey: "<OPENAI_KEY_1>",
  anthropicKey: "<ANTHROPIC_KEY_1>",
  awsKeyId: "<AWS_KEY_1>",
  dbUrl: "<DB_URL_1>",
  notifyEmail: "<EMAIL_1>",
  clientIp: "<IPV4_1>",
};
\`\`\`

Make sure \`<JWT_1>\` is rotated before redeploying.`;

interface DetectorOptions {
  apiKeys: boolean;
  jwtAndAuth: boolean;
  dbUrls: boolean;
  emails: boolean;
  ips: boolean;
  entropyScan: boolean;
  entropyThreshold: number;
}

interface RedactedFinding {
  placeholder: string;
  original: string;
  category: string;
  method: string;
  occurrences: number;
}

interface PatternRule {
  tag: string;
  category: string;
  group: keyof Pick<DetectorOptions, 'apiKeys' | 'jwtAndAuth' | 'dbUrls' | 'emails' | 'ips'>;
  regex: RegExp;
}

const PATTERN_RULES: PatternRule[] = [
  {
    tag: 'PRIVATE_KEY',
    category: 'Private Key Block',
    group: 'apiKeys',
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    tag: 'OPENAI_KEY',
    category: 'OpenAI API Key',
    group: 'apiKeys',
    regex: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    tag: 'ANTHROPIC_KEY',
    category: 'Anthropic API Key',
    group: 'apiKeys',
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    tag: 'AWS_KEY',
    category: 'AWS Access Key ID',
    group: 'apiKeys',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    tag: 'GCP_KEY',
    category: 'Google Cloud API Key',
    group: 'apiKeys',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
  },
  {
    tag: 'GITHUB_TOKEN',
    category: 'GitHub Token',
    group: 'apiKeys',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  },
  {
    tag: 'SLACK_TOKEN',
    category: 'Slack Token',
    group: 'apiKeys',
    regex: /\bxox[baprs]-[0-9A-Za-z-]{12,}\b/g,
  },
  {
    tag: 'STRIPE_KEY',
    category: 'Stripe Secret Key',
    group: 'apiKeys',
    regex: /\b(?:sk|rk|pk)_(?:live|test)_[0-9a-zA-Z]{16,}\b/g,
  },
  {
    tag: 'JWT',
    category: 'JSON Web Token',
    group: 'jwtAndAuth',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  },
  {
    tag: 'DB_URL',
    category: 'Database Connection URI',
    group: 'dbUrls',
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp):\/\/[^\s"'`<>]+/gi,
  },
  {
    tag: 'EMAIL',
    category: 'Email Address',
    group: 'emails',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    tag: 'IPV4',
    category: 'IPv4 Address',
    group: 'ips',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  },
];

const IGNORED_IPS = new Set(['127.0.0.1', '0.0.0.0', '255.255.255.255']);
const SECRET_ENV_KEY_HINT = /(?:secret|token|key|pass|password|auth|credential|pwd|signing|private)/i;

function maskSecretPreview(secret: string): string {
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

function scrubText(
  input: string,
  options: DetectorOptions
): { scrubbed: string; findings: RedactedFinding[]; vault: Map<string, string> } {
  if (!input) {
    return { scrubbed: '', findings: [], vault: new Map() };
  }

  const originalToPlaceholder = new Map<string, string>();
  const findingsMap = new Map<string, RedactedFinding>();
  const tagCounters = new Map<string, number>();

  const registerSecret = (original: string, tag: string, category: string, method: string) => {
    const existing = originalToPlaceholder.get(original);
    if (existing) {
      const f = findingsMap.get(existing);
      if (f) f.occurrences += 1;
      return existing;
    }

    const nextNum = (tagCounters.get(tag) ?? 0) + 1;
    tagCounters.set(tag, nextNum);
    const placeholder = `<${tag}_${nextNum}>`;
    originalToPlaceholder.set(original, placeholder);
    findingsMap.set(placeholder, {
      placeholder,
      original,
      category,
      method,
      occurrences: 1,
    });
    return placeholder;
  };

  let output = input;

  // Pass 1: Explicit regex detectors
  for (const rule of PATTERN_RULES) {
    if (!options[rule.group]) continue;
    output = output.replace(rule.regex, (match) => {
      if (rule.tag === 'IPV4' && IGNORED_IPS.has(match)) return match;
      // Avoid double-redacting already inserted placeholders
      if (match.startsWith('<') && match.endsWith('>')) return match;
      return registerSecret(match, rule.tag, rule.category, 'Regex');
    });
  }

  // Pass 2: High-entropy secrets in KEY=VALUE assignments or JSON secret properties
  if (options.entropyScan) {
    output = output.replace(
      /([A-Za-z0-9_.-]{2,48})(\s*[:=]\s*["']?)([^\s"'`<>,;]{14,})(["']?)/g,
      (full, key: string, sep: string, val: string, quote: string) => {
        if (val.startsWith('<') && val.endsWith('>')) return full;
        if (/^https?:\/\//i.test(val) || val.includes('/Users/') || val.includes('/home/')) {
          return full;
        }

        const entropy = calculateShannonEntropy(val);
        const keyLooksSensitive = SECRET_ENV_KEY_HINT.test(key);
        const threshold = keyLooksSensitive
          ? Math.max(3.2, options.entropyThreshold - 0.5)
          : options.entropyThreshold;

        if (entropy >= threshold) {
          const placeholder = registerSecret(
            val,
            keyLooksSensitive ? 'ENV_SECRET' : 'HIGH_ENTROPY',
            keyLooksSensitive ? 'Env / Config Secret' : 'High-Entropy Token',
            `Entropy (${entropy.toFixed(2)} bits)`
          );
          return `${key}${sep}${placeholder}${quote}`;
        }

        return full;
      }
    );
  }

  const vault = new Map<string, string>();
  const findings = Array.from(findingsMap.values());
  for (const item of findings) {
    vault.set(item.placeholder, item.original);
  }

  return { scrubbed: output, findings, vault };
}

export default function SecretScrubber() {
  const { success, info } = useToast();
  const [activeTab, setActiveTab] = useState<'scrub' | 'rehydrate'>('scrub');
  const [rawInput, setRawInput] = useState(SAMPLE_SENSITIVE_LOG);
  const [aiResponseInput, setAiResponseInput] = useState(SAMPLE_AI_RESPONSE);
  const [revealVault, setRevealVault] = useState(false);

  const [options, setOptions] = useState<DetectorOptions>({
    apiKeys: true,
    jwtAndAuth: true,
    dbUrls: true,
    emails: true,
    ips: true,
    entropyScan: true,
    entropyThreshold: 4.0,
  });

  const { scrubbed, findings, vault } = useMemo(
    () => scrubText(rawInput, options),
    [rawInput, options]
  );

  const rehydratedResult = useMemo(() => {
    if (!aiResponseInput) {
      return { text: '', restoredCount: 0, unresolved: [] as string[] };
    }

    let restoredCount = 0;
    const unresolvedSet = new Set<string>();

    const text = aiResponseInput.replace(/<([A-Z0-9_]+_\d+)>/g, (token) => {
      const original = vault.get(token);
      if (original !== undefined) {
        restoredCount++;
        return original;
      }
      unresolvedSet.add(token);
      return token;
    });

    return {
      text,
      restoredCount,
      unresolved: Array.from(unresolvedSet),
    };
  }, [aiResponseInput, vault]);

  const handleWipeRam = () => {
    setRawInput('');
    setAiResponseInput('');
    setRevealVault(false);
    success('Wiped RAM vault', 'All inputs and secret mappings cleared from memory.');
  };

  const toggleOption = (
    key: keyof Pick<
      DetectorOptions,
      'apiKeys' | 'jwtAndAuth' | 'dbUrls' | 'emails' | 'ips' | 'entropyScan'
    >
  ) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      {/* Mode Tabs + RAM Vault Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setActiveTab('scrub')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              activeTab === 'scrub'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>1. Scrub &amp; Redact</span>
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 font-mono text-[10px]">
              {findings.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rehydrate')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              activeTab === 'rehydrate'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>2. Re-hydrate AI Response</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 font-mono text-[11px] text-emerald-600 sm:inline-flex dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{vault.size} mapping(s) in RAM only</span>
          </span>
          <button
            type="button"
            onClick={handleWipeRam}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/15 dark:text-rose-400"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Wipe RAM Vault</span>
          </button>
        </div>
      </div>

      {activeTab === 'scrub' ? (
        <>
          {/* Detector Toggles & Entropy Slider */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['apiKeys', 'API & Cloud Keys'],
                  ['jwtAndAuth', 'JWTs'],
                  ['dbUrls', 'DB URIs'],
                  ['emails', 'Emails'],
                  ['ips', 'IPv4'],
                  ['entropyScan', 'Entropy Scan'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors',
                    options[key]
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={options[key]}
                    onChange={() => toggleOption(key)}
                    className="accent-emerald-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {options.entropyScan && (
              <label className="flex items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                <span>Entropy ≥ {options.entropyThreshold.toFixed(1)}</span>
                <input
                  type="range"
                  min={3.2}
                  max={5.0}
                  step={0.1}
                  value={options.entropyThreshold}
                  onChange={(e) =>
                    setOptions((prev) => ({
                      ...prev,
                      entropyThreshold: Number(e.target.value),
                    }))
                  }
                  className="w-24 accent-emerald-500"
                />
              </label>
            )}
          </div>

          {/* Scrub Split-Pane */}
          <SplitPaneEditor
            leftTitle="Raw Input (.env / Logs / Stack Trace)"
            leftSubtitle="never persisted"
            leftValue={rawInput}
            onLeftChange={setRawInput}
            leftPlaceholder="Paste .env files, crash logs, JSON configs, or stack traces..."
            leftActions={
              <button
                type="button"
                onClick={() => setRawInput(SAMPLE_SENSITIVE_LOG)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
            }
            rightTitle="Scrubbed Prompt-Safe Output"
            rightSubtitle={`${findings.length} unique secret(s) redacted`}
            rightValue={scrubbed}
            rightReadOnly
            rightActions={
              <>
                <CopyButton
                  value={scrubbed}
                  disabled={!scrubbed}
                  toastMessage="Copied scrubbed text (safe to paste into LLM)"
                />
                <DownloadButton
                  content={scrubbed}
                  filename="scrubbed-output.txt"
                  disabled={!scrubbed}
                  label="Export"
                />
              </>
            }
          />

          {/* In-RAM Mapping Vault Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-500" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                  Volatile RAM Placeholder Vault ({findings.length})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealVault((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  {revealVault ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{revealVault ? 'Mask values' : 'Reveal values'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('rehydrate');
                    info('Switched to Re-hydrate tab', 'Paste an AI response to restore secrets.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Go to Re-hydrate</span>
                </button>
              </div>
            </div>

            {findings.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                No secrets or PII detected with the active rules.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-2 font-medium">Placeholder</th>
                      <th className="px-4 py-2 font-medium">Category</th>
                      <th className="px-4 py-2 font-medium">Detection</th>
                      <th className="px-4 py-2 font-medium">Original Value (RAM)</th>
                      <th className="px-4 py-2 text-right font-medium">Hits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono dark:divide-zinc-800/80">
                    {findings.map((item) => (
                      <tr key={item.placeholder} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-2 font-semibold text-emerald-600 dark:text-emerald-400">
                          {item.placeholder}
                        </td>
                        <td className="px-4 py-2 font-sans text-slate-700 dark:text-zinc-300">
                          {item.category}
                        </td>
                        <td className="px-4 py-2 text-[11px] text-slate-500 dark:text-zinc-400">
                          {item.method}
                        </td>
                        <td className="max-w-xs truncate px-4 py-2 text-slate-600 dark:text-zinc-300">
                          {revealVault ? item.original : maskSecretPreview(item.original)}
                        </td>
                        <td className="px-4 py-2 text-right text-slate-500 dark:text-zinc-400">
                          {item.occurrences}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Re-hydrate Tab */
        <div className="space-y-3">
          {rehydratedResult.unresolved.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              Unresolved placeholder(s) not found in the current RAM vault:{' '}
              <span className="font-mono font-semibold">
                {rehydratedResult.unresolved.join(', ')}
              </span>
            </div>
          )}

          <SplitPaneEditor
            leftTitle="AI Response (with Placeholders)"
            leftSubtitle={`${vault.size} vault entries available`}
            leftValue={aiResponseInput}
            onLeftChange={setAiResponseInput}
            leftPlaceholder="Paste the LLM response containing <AWS_KEY_1>, <EMAIL_1>, etc..."
            leftActions={
              <button
                type="button"
                onClick={() => setAiResponseInput(SAMPLE_AI_RESPONSE)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sample</span>
              </button>
            }
            rightTitle="Re-hydrated Local Output"
            rightSubtitle={`${rehydratedResult.restoredCount} placeholder(s) restored`}
            rightValue={rehydratedResult.text}
            rightReadOnly
            rightActions={
              <>
                <CopyButton
                  value={rehydratedResult.text}
                  disabled={!rehydratedResult.text}
                  toastMessage="Copied re-hydrated output"
                />
                <DownloadButton
                  content={rehydratedResult.text}
                  filename="rehydrated-output.txt"
                  disabled={!rehydratedResult.text}
                  label="Export"
                />
              </>
            }
          />
        </div>
      )}
    </div>
  );
}
