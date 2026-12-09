import { useEffect, useState } from 'react';
import { Binary, Fingerprint, Hash, RefreshCw } from 'lucide-react';
import { CopyButton, DownloadButton, Dropzone, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/download';

type ToolkitTab = 'encoding' | 'crypto' | 'ids';
type IdKind = 'uuidv4' | 'uuidv7' | 'ulid' | 'nanoid';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function utf8ToBase64(str: string, urlSafe: boolean): string {
  const b64 = bytesToBase64(new TextEncoder().encode(str));
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

function base64ToUtf8(b64: string): string {
  const cleaned = b64.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = cleaned.padEnd(Math.ceil(cleaned.length / 4) * 4, '=');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// --- ID Generators (100% Web Crypto CSPRNG) ---
function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = bytesToHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// RFC 9562 UUIDv7 (48-bit Unix ms timestamp + 4-bit version 7 + 12-bit rand_a + 2-bit variant + 62-bit rand_b)
function generateUuidV7(): string {
  const now = BigInt(Date.now());
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);

  b[0] = Number((now >> 40n) & 0xffn);
  b[1] = Number((now >> 32n) & 0xffn);
  b[2] = Number((now >> 24n) & 0xffn);
  b[3] = Number((now >> 16n) & 0xffn);
  b[4] = Number((now >> 8n) & 0xffn);
  b[5] = Number(now & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;

  const h = bytesToHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function generateUlid(): string {
  let ts = Date.now();
  let timeChars = '';
  for (let i = 0; i < 10; i++) {
    timeChars = CROCKFORD[ts % 32] + timeChars;
    ts = Math.floor(ts / 32);
  }
  const randBytes = new Uint8Array(16);
  crypto.getRandomValues(randBytes);
  let randChars = '';
  for (let i = 0; i < 16; i++) {
    randChars += CROCKFORD[randBytes[i] & 31];
  }
  return timeChars + randChars;
}

const NANOID_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
function generateNanoId(size = 21): string {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < size; i++) {
    out += NANOID_ALPHABET[bytes[i] & 63];
  }
  return out;
}

function generateBulkIds(kind: IdKind, count: number, nanoLength: number): string[] {
  const safeCount = Math.min(500, Math.max(1, count));
  const out: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    if (kind === 'uuidv4') out.push(generateUuidV4());
    else if (kind === 'uuidv7') out.push(generateUuidV7());
    else if (kind === 'ulid') out.push(generateUlid());
    else out.push(generateNanoId(nanoLength));
  }
  return out;
}

export default function CryptoIdToolkit() {
  const { success, error } = useToast();
  const [tab, setTab] = useState<ToolkitTab>('encoding');

  // Encoding tab state
  const [plainText, setPlainText] = useState('LocalForge — 100% Local Developer Suite 🚀');
  const [urlSafeB64, setUrlSafeB64] = useState(false);
  const [encodedInput, setEncodedInput] = useState('');
  const [decodeMode, setDecodeMode] = useState<'base64' | 'url'>('base64');
  const [fileBase64, setFileBase64] = useState<{ name: string; size: number; dataUri: string } | null>(
    null
  );

  // Crypto tab state
  const [hashInput, setHashInput] = useState('hello localforge');
  const [hmacSecret, setHmacSecret] = useState('my-signing-secret');
  const [digests, setDigests] = useState<Record<string, string>>({});
  const [fileHash, setFileHash] = useState<{ name: string; size: number; sha256: string } | null>(
    null
  );

  // Bulk IDs tab state
  const [idKind, setIdKind] = useState<IdKind>('uuidv7');
  const [idCount, setIdCount] = useState(20);
  const [nanoLen, setNanoLen] = useState(21);
  const [generatedIds, setGeneratedIds] = useState<string[]>(() => generateBulkIds('uuidv7', 20, 21));

  // Compute Web Crypto hashes + HMAC live
  useEffect(() => {
    let cancelled = false;
    async function compute() {
      const data = new TextEncoder().encode(hashInput);
      const [sha1, sha256, sha384, sha512] = await Promise.all([
        crypto.subtle.digest('SHA-1', data),
        crypto.subtle.digest('SHA-256', data),
        crypto.subtle.digest('SHA-384', data),
        crypto.subtle.digest('SHA-512', data),
      ]);

      let hmac256 = '';
      let hmac512 = '';
      if (hmacSecret) {
        const keyBytes = new TextEncoder().encode(hmacSecret);
        const [k256, k512] = await Promise.all([
          crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
          crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']),
        ]);
        const [sig256, sig512] = await Promise.all([
          crypto.subtle.sign('HMAC', k256, data),
          crypto.subtle.sign('HMAC', k512, data),
        ]);
        hmac256 = bytesToHex(new Uint8Array(sig256));
        hmac512 = bytesToHex(new Uint8Array(sig512));
      }

      if (!cancelled) {
        setDigests({
          'SHA-256': bytesToHex(new Uint8Array(sha256)),
          'SHA-512': bytesToHex(new Uint8Array(sha512)),
          'SHA-384': bytesToHex(new Uint8Array(sha384)),
          'SHA-1': bytesToHex(new Uint8Array(sha1)),
          'HMAC-SHA256': hmac256,
          'HMAC-SHA512': hmac512,
        });
      }
    }
    void compute();
    return () => {
      cancelled = true;
    };
  }, [hashInput, hmacSecret]);

  const b64Encoded = utf8ToBase64(plainText, urlSafeB64);
  const urlEncoded = encodeURIComponent(plainText);

  const decodedOutput = (() => {
    if (!encodedInput.trim()) return { ok: true, value: '' };
    try {
      return {
        ok: true,
        value:
          decodeMode === 'base64'
            ? base64ToUtf8(encodedInput)
            : decodeURIComponent(encodedInput),
      };
    } catch (err) {
      return {
        ok: false,
        value: err instanceof Error ? err.message : 'Invalid encoded input',
      };
    }
  })();

  const handleFileToBase64 = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      error('File too large for Base64 preview', 'Keep files under 15 MB for browser Data URI encoding.');
      return;
    }
    const buf = await file.arrayBuffer();
    const b64 = bytesToBase64(new Uint8Array(buf));
    const mime = file.type || 'application/octet-stream';
    setFileBase64({
      name: file.name,
      size: file.size,
      dataUri: `data:${mime};base64,${b64}`,
    });
    success(`Encoded ${file.name} to Base64 locally`);
  };

  const handleFileSha256 = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    setFileHash({
      name: file.name,
      size: file.size,
      sha256: bytesToHex(new Uint8Array(digest)),
    });
    success(`Computed SHA-256 checksum for ${file.name}`);
  };

  const regenerateIds = (nextKind = idKind, nextCount = idCount, nextNano = nanoLen) => {
    setGeneratedIds(generateBulkIds(nextKind, nextCount, nextNano));
  };

  const idsText = generatedIds.join('\n');

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setTab('encoding')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              tab === 'encoding'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Binary className="h-3.5 w-3.5" />
            <span>Base64 &amp; URL Codec</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('crypto')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              tab === 'crypto'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Hash className="h-3.5 w-3.5" />
            <span>SHA-256 / HMAC</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('ids')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
              tab === 'ids'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
          >
            <Fingerprint className="h-3.5 w-3.5" />
            <span>Bulk UUID / ULID / NanoID</span>
          </button>
        </div>
      </div>

      {tab === 'encoding' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Encode */}
            <PaneCard
              title="Encode Plain Text"
              className="min-h-[340px]"
              actions={
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={urlSafeB64}
                    onChange={(e) => setUrlSafeB64(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Base64URL</span>
                </label>
              }
            >
              <div className="space-y-3 p-3.5 text-xs">
                <textarea
                  rows={4}
                  value={plainText}
                  onChange={(e) => setPlainText(e.target.value)}
                  placeholder="Type UTF-8 text to encode..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                />

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-600 dark:text-zinc-300">
                      {urlSafeB64 ? 'Base64URL' : 'Base64'}
                    </span>
                    <CopyButton value={b64Encoded} />
                  </div>
                  <pre className="max-h-24 overflow-auto break-all whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950">
                    {b64Encoded}
                  </pre>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-600 dark:text-zinc-300">
                      URL Encoded (encodeURIComponent)
                    </span>
                    <CopyButton value={urlEncoded} />
                  </div>
                  <pre className="max-h-24 overflow-auto break-all whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950">
                    {urlEncoded}
                  </pre>
                </div>
              </div>
            </PaneCard>

            {/* Decode */}
            <PaneCard
              title="Decode Base64 / URL"
              className="min-h-[340px]"
              actions={
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-950">
                  <button
                    type="button"
                    onClick={() => setDecodeMode('base64')}
                    className={cn(
                      'rounded px-2 py-0.5 font-medium',
                      decodeMode === 'base64'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    )}
                  >
                    Base64
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecodeMode('url')}
                    className={cn(
                      'rounded px-2 py-0.5 font-medium',
                      decodeMode === 'url'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    )}
                  >
                    URL
                  </button>
                </div>
              }
            >
              <div className="space-y-3 p-3.5 text-xs">
                <textarea
                  rows={5}
                  value={encodedInput}
                  onChange={(e) => setEncodedInput(e.target.value)}
                  placeholder={
                    decodeMode === 'base64'
                      ? 'Paste Base64 or Base64URL string to decode...'
                      : 'Paste percent-encoded URL string...'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                />

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-600 dark:text-zinc-300">
                      Decoded UTF-8 Output
                    </span>
                    <CopyButton value={decodedOutput.value} disabled={!decodedOutput.ok || !decodedOutput.value} />
                  </div>
                  <pre
                    className={cn(
                      'min-h-[110px] max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border p-2.5 font-mono text-xs',
                      decodedOutput.ok
                        ? 'border-slate-200 bg-slate-50 text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200'
                        : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                    )}
                  >
                    {decodedOutput.value || '// Decoded text will appear here'}
                  </pre>
                </div>
              </div>
            </PaneCard>
          </div>

          {/* File to Base64 */}
          <div className="space-y-3">
            <Dropzone
              multiple={false}
              compact
              onFilesSelected={handleFileToBase64}
              title="File to Base64 / Data URI Encoder"
              description="Drop an image, font, or small binary file to generate an inline Base64 Data URI locally."
            />
            {fileBase64 && (
              <PaneCard
                title={`Base64 Data URI — ${fileBase64.name}`}
                subtitle={formatBytes(fileBase64.size)}
                className="min-h-[140px]"
                actions={
                  <>
                    <CopyButton value={fileBase64.dataUri} label="Copy Data URI" />
                    <DownloadButton
                      content={fileBase64.dataUri}
                      filename={`${fileBase64.name}.base64.txt`}
                      label="Download"
                    />
                  </>
                }
              >
                <textarea
                  readOnly
                  rows={4}
                  value={fileBase64.dataUri}
                  className="w-full resize-none bg-transparent p-3 font-mono text-[11px] break-all text-slate-700 focus:outline-none dark:text-zinc-300"
                />
              </PaneCard>
            )}
          </div>
        </div>
      )}

      {tab === 'crypto' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <PaneCard title="Message Input" className="min-h-[220px]">
                <textarea
                  rows={7}
                  value={hashInput}
                  onChange={(e) => setHashInput(e.target.value)}
                  placeholder="Enter text to hash or sign with HMAC..."
                  spellCheck={false}
                  className="w-full resize-y bg-transparent p-3.5 font-mono text-xs text-slate-800 focus:outline-none dark:text-zinc-200"
                />
              </PaneCard>

              <PaneCard title="HMAC Secret Key (RAM only)" className="min-h-[100px]">
                <div className="p-3">
                  <input
                    type="text"
                    value={hmacSecret}
                    onChange={(e) => setHmacSecret(e.target.value)}
                    placeholder="Enter HMAC secret key..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </PaneCard>
            </div>

            <div className="lg:col-span-7">
              <PaneCard title="Web Crypto Digests & HMAC" subtitle="hex encoded" className="h-full min-h-[336px]">
                <div className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {Object.entries(digests).map(([algo, val]) => (
                    <div key={algo} className="space-y-1 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          {algo}
                        </span>
                        <CopyButton value={val} disabled={!val} />
                      </div>
                      <p className="break-all font-mono text-xs text-slate-700 dark:text-zinc-300">
                        {val || '—'}
                      </p>
                    </div>
                  ))}
                </div>
              </PaneCard>
            </div>
          </div>

          <Dropzone
            multiple={false}
            compact
            onFilesSelected={handleFileSha256}
            title="Compute Local File SHA-256 Checksum"
            description="Drop any file to verify its SHA-256 integrity hash locally via Web Crypto API."
          />

          {fileHash && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 font-mono text-xs">
              <div className="min-w-0">
                <p className="font-sans font-semibold text-emerald-800 dark:text-emerald-300">
                  {fileHash.name} ({formatBytes(fileHash.size)})
                </p>
                <p className="mt-1 break-all text-emerald-700 dark:text-emerald-400">
                  SHA-256: {fileHash.sha256}
                </p>
              </div>
              <CopyButton value={fileHash.sha256} label="Copy SHA-256" />
            </div>
          )}
        </div>
      )}

      {tab === 'ids' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['uuidv7', 'UUIDv7 (Time-Ordered)'],
                  ['uuidv4', 'UUIDv4 (Random)'],
                  ['ulid', 'ULID (Sortable)'],
                  ['nanoid', 'NanoID'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setIdKind(kind);
                    regenerateIds(kind, idCount, nanoLen);
                  }}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 font-medium transition-colors',
                    idKind === kind
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
                <span>Count:</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={idCount}
                  onChange={(e) => {
                    const n = Math.min(500, Math.max(1, Number(e.target.value) || 1));
                    setIdCount(n);
                    regenerateIds(idKind, n, nanoLen);
                  }}
                  className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>

              {idKind === 'nanoid' && (
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
                  <span>Length:</span>
                  <input
                    type="number"
                    min={8}
                    max={64}
                    value={nanoLen}
                    onChange={(e) => {
                      const l = Math.min(64, Math.max(8, Number(e.target.value) || 21));
                      setNanoLen(l);
                      regenerateIds(idKind, idCount, l);
                    }}
                    className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
              )}

              <button
                type="button"
                onClick={() => regenerateIds()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 font-medium text-white hover:bg-emerald-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
            </div>
          </div>

          <PaneCard
            title={`Generated ${idKind.toUpperCase()} (${generatedIds.length})`}
            subtitle="crypto.getRandomValues CSPRNG"
            className="min-h-[380px]"
            actions={
              <>
                <CopyButton value={idsText} label="Copy All" toastMessage={`Copied ${generatedIds.length} IDs`} />
                <DownloadButton content={idsText} filename={`${idKind}-batch.txt`} label=".txt" />
                <DownloadButton
                  content={JSON.stringify(generatedIds, null, 2)}
                  filename={`${idKind}-batch.json`}
                  mimeType="application/json"
                  label=".json"
                />
              </>
            }
          >
            <textarea
              readOnly
              value={idsText}
              spellCheck={false}
              className="h-full min-h-[320px] w-full resize-none bg-transparent p-4 font-mono text-xs leading-6 text-slate-800 focus:outline-none dark:text-zinc-200"
            />
          </PaneCard>
        </div>
      )}
    </div>
  );
}
