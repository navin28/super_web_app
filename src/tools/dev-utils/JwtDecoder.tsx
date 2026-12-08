import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  ShieldCheck,
  ShieldX,
  Sparkles,
} from 'lucide-react';
import { CopyButton, PaneCard, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as Record<string, unknown>;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function signDemoHs256Jwt(secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    sub: 'usr_2048',
    name: 'LocalForge Developer',
    role: 'admin',
    scope: ['read:tools', 'verify:jwt'],
    iat: now,
    exp: now + 3600,
  };
  const enc = new TextEncoder();
  const h = uint8ArrayToBase64Url(enc.encode(JSON.stringify(header)));
  const p = uint8ArrayToBase64Url(enc.encode(JSON.stringify(payload)));
  const signingInput = `${h}.${p}`;

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
  const sig = uint8ArrayToBase64Url(new Uint8Array(sigBuf));
  return `${signingInput}.${sig}`;
}

async function verifyJwtSignature(
  token: string,
  alg: string,
  keyInput: string,
  secretIsBase64: boolean
): Promise<{ status: 'verified' | 'invalid' | 'error'; message: string }> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { status: 'error', message: 'JWT must have 3 dot-separated segments.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlToUint8Array(sigB64);
  const sigBytes = signature.slice();

  try {
    if (alg.startsWith('HS')) {
      const hash = alg === 'HS512' ? 'SHA-512' : alg === 'HS384' ? 'SHA-384' : 'SHA-256';
      const rawKey = secretIsBase64
        ? base64UrlToUint8Array(keyInput.trim()).slice()
        : new TextEncoder().encode(keyInput);
      const cryptoKey = await crypto.subtle.importKey(
        'raw',
        rawKey,
        { name: 'HMAC', hash },
        false,
        ['verify']
      );
      const ok = await crypto.subtle.verify('HMAC', cryptoKey, sigBytes, data);
      return ok
        ? { status: 'verified', message: `Valid ${alg} HMAC signature (Web Crypto API)` }
        : { status: 'invalid', message: `${alg} signature mismatch` };
    }

    if (alg.startsWith('RS') || alg.startsWith('PS')) {
      const hash =
        alg.endsWith('512') ? 'SHA-512' : alg.endsWith('384') ? 'SHA-384' : 'SHA-256';
      const algoName = alg.startsWith('PS') ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5';
      const trimmedKey = keyInput.trim();
      let cryptoKey: CryptoKey;

      if (trimmedKey.startsWith('{')) {
        const jwk = JSON.parse(trimmedKey) as JsonWebKey;
        cryptoKey = await crypto.subtle.importKey(
          'jwk',
          jwk,
          { name: algoName, hash },
          false,
          ['verify']
        );
      } else {
        const spki = pemToArrayBuffer(trimmedKey);
        cryptoKey = await crypto.subtle.importKey(
          'spki',
          spki,
          { name: algoName, hash },
          false,
          ['verify']
        );
      }

      const verifyParams =
        algoName === 'RSA-PSS'
          ? { name: 'RSA-PSS', saltLength: hash === 'SHA-512' ? 64 : hash === 'SHA-384' ? 48 : 32 }
          : { name: 'RSASSA-PKCS1-v1_5' };

      const ok = await crypto.subtle.verify(verifyParams, cryptoKey, sigBytes, data);
      return ok
        ? { status: 'verified', message: `Valid ${alg} RSA signature (Web Crypto API)` }
        : { status: 'invalid', message: `${alg} signature mismatch` };
    }

    if (alg === 'ES256' || alg === 'ES384') {
      const namedCurve = alg === 'ES384' ? 'P-384' : 'P-256';
      const hash = alg === 'ES384' ? 'SHA-384' : 'SHA-256';
      const trimmedKey = keyInput.trim();
      const cryptoKey = trimmedKey.startsWith('{')
        ? await crypto.subtle.importKey(
            'jwk',
            JSON.parse(trimmedKey) as JsonWebKey,
            { name: 'ECDSA', namedCurve },
            false,
            ['verify']
          )
        : await crypto.subtle.importKey(
            'spki',
            pemToArrayBuffer(trimmedKey),
            { name: 'ECDSA', namedCurve },
            false,
            ['verify']
          );

      const ok = await crypto.subtle.verify({ name: 'ECDSA', hash }, cryptoKey, sigBytes, data);
      return ok
        ? { status: 'verified', message: `Valid ${alg} ECDSA signature (Web Crypto API)` }
        : { status: 'invalid', message: `${alg} signature mismatch` };
    }

    return { status: 'error', message: `Algorithm "${alg}" is not supported for browser verification.` };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Key import or verification failed.',
    };
  }
}

function formatRelativeSeconds(diffSec: number): string {
  const abs = Math.abs(Math.round(diffSec));
  const suffix = diffSec >= 0 ? 'from now' : 'ago';
  if (abs < 60) return `${abs}s ${suffix}`;
  if (abs < 3600) return `${Math.floor(abs / 60)}m ${abs % 60}s ${suffix}`;
  if (abs < 86400) return `${Math.floor(abs / 3600)}h ${Math.floor((abs % 3600) / 60)}m ${suffix}`;
  return `${Math.floor(abs / 86400)}d ${Math.floor((abs % 86400) / 3600)}h ${suffix}`;
}

export default function JwtDecoder() {
  const { success } = useToast();
  const [token, setToken] = useState('');
  const [verifyKey, setVerifyKey] = useState('localforge-demo-secret');
  const [secretIsBase64, setSecretIsBase64] = useState(false);
  const [verifyState, setVerifyState] = useState<{
    status: 'idle' | 'verified' | 'invalid' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // Generate a fresh demo HS256 JWT at runtime via Web Crypto API
  useEffect(() => {
    void signDemoHs256Jwt('localforge-demo-secret').then(setToken);
  }, []);

  const decoded = useMemo(() => {
    const cleaned = token.trim().replace(/^Bearer\s+/i, '');
    if (!cleaned) {
      return { ok: false as const, error: 'Paste a JWT token above to decode.' };
    }
    const parts = cleaned.split('.');
    if (parts.length !== 3) {
      return {
        ok: false as const,
        error: `Expected 3 dot-separated JWT segments, found ${parts.length}.`,
      };
    }
    try {
      const header = decodeBase64UrlJson(parts[0]);
      const payload = decodeBase64UrlJson(parts[1]);
      return {
        ok: true as const,
        cleaned,
        parts,
        header,
        payload,
        alg: typeof header.alg === 'string' ? header.alg : 'HS256',
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Failed to decode Base64URL JSON segments.',
      };
    }
  }, [token]);

  useEffect(() => {
    if (!decoded.ok || !verifyKey.trim()) {
      setVerifyState({ status: 'idle', message: '' });
      return;
    }

    let cancelled = false;
    void verifyJwtSignature(decoded.cleaned, decoded.alg, verifyKey, secretIsBase64).then((res) => {
      if (!cancelled) setVerifyState(res);
    });
    return () => {
      cancelled = true;
    };
  }, [decoded, verifyKey, secretIsBase64]);

  const timeClaims = useMemo(() => {
    if (!decoded.ok) return [];
    const nowSec = Math.floor(Date.now() / 1000);
    const items: Array<{
      claim: string;
      label: string;
      unix: number;
      iso: string;
      relative: string;
      status: 'ok' | 'expired' | 'future';
    }> = [];

    for (const [claim, label] of [
      ['iat', 'Issued At'],
      ['nbf', 'Not Before'],
      ['exp', 'Expires At'],
    ] as const) {
      const raw = decoded.payload[claim];
      if (typeof raw === 'number') {
        const diff = raw - nowSec;
        const status =
          claim === 'exp'
            ? diff < 0
              ? 'expired'
              : 'ok'
            : claim === 'nbf' && diff > 0
              ? 'future'
              : 'ok';
        items.push({
          claim,
          label,
          unix: raw,
          iso: new Date(raw * 1000).toISOString(),
          relative: formatRelativeSeconds(diff),
          status,
        });
      }
    }
    return items;
  }, [decoded]);

  const handleGenerateDemo = async () => {
    const demoSecret = 'localforge-demo-secret';
    const fresh = await signDemoHs256Jwt(demoSecret);
    setToken(fresh);
    setVerifyKey(demoSecret);
    setSecretIsBase64(false);
    success('Generated fresh HS256 demo JWT locally');
  };

  return (
    <div className="space-y-4">
      {/* Encoded JWT Input */}
      <PaneCard
        title="Encoded JWT (Bearer prefix stripped automatically)"
        subtitle={decoded.ok ? `alg: ${decoded.alg}` : 'paste token'}
        className="min-h-[155px]"
        actions={
          <>
            <button
              type="button"
              onClick={handleGenerateDemo}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Generate Demo JWT</span>
            </button>
            <CopyButton value={token} disabled={!token} label="Copy JWT" />
          </>
        }
      >
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={4}
          spellCheck={false}
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
          className="w-full resize-y bg-transparent p-3.5 font-mono text-xs leading-relaxed break-all text-slate-800 focus:outline-none dark:text-zinc-200"
        />
      </PaneCard>

      {!decoded.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{decoded.error}</span>
        </div>
      ) : (
        <>
          {/* Claims Timeline Badges */}
          {timeClaims.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {timeClaims.map((tc) => (
                <div
                  key={tc.claim}
                  className={cn(
                    'rounded-xl border p-3 text-xs',
                    tc.status === 'expired'
                      ? 'border-rose-500/35 bg-rose-500/10'
                      : tc.status === 'future'
                        ? 'border-amber-500/35 bg-amber-500/10'
                        : 'border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200">
                      <Clock className="h-3.5 w-3.5 text-emerald-500" />
                      {tc.label} (<code className="font-mono">{tc.claim}</code>)
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold',
                        tc.status === 'expired'
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          : tc.status === 'future'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      )}
                    >
                      {tc.status === 'expired' ? 'EXPIRED' : tc.relative}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                    {tc.iso}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Header + Payload + Web Crypto Signature Verification */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <PaneCard
                title="Header (JOSE)"
                subtitle="segment 1"
                className="min-h-[160px]"
                actions={<CopyButton value={JSON.stringify(decoded.header, null, 2)} />}
              >
                <pre className="p-3.5 font-mono text-xs text-rose-700 dark:text-rose-300">
                  {JSON.stringify(decoded.header, null, 2)}
                </pre>
              </PaneCard>

              <PaneCard
                title="Payload (Claims)"
                subtitle="segment 2"
                className="min-h-[250px]"
                actions={<CopyButton value={JSON.stringify(decoded.payload, null, 2)} />}
              >
                <pre className="p-3.5 font-mono text-xs text-violet-700 dark:text-violet-300">
                  {JSON.stringify(decoded.payload, null, 2)}
                </pre>
              </PaneCard>
            </div>

            <div className="lg:col-span-6">
              <PaneCard
                title="Local Signature Verification (Web Crypto API)"
                subtitle={decoded.alg}
                className="h-full min-h-[426px]"
              >
                <div className="space-y-4 p-4 text-xs">
                  {/* Verification Status Banner */}
                  <div
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 font-medium',
                      verifyState.status === 'verified' &&
                        'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                      verifyState.status === 'invalid' &&
                        'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                      verifyState.status === 'error' &&
                        'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300',
                      verifyState.status === 'idle' &&
                        'border-slate-200 bg-slate-50 text-slate-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                    )}
                  >
                    {verifyState.status === 'verified' ? (
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                    ) : verifyState.status === 'invalid' ? (
                      <ShieldX className="h-4 w-4 shrink-0" />
                    ) : verifyState.status === 'error' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                    ) : (
                      <KeyRound className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {verifyState.message ||
                        `Enter your ${decoded.alg.startsWith('HS') ? 'HMAC secret' : 'PEM Public Key / JWK'} below to verify locally.`}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="font-medium text-slate-700 dark:text-zinc-300">
                        {decoded.alg.startsWith('HS')
                          ? `HMAC Secret (${decoded.alg})`
                          : `Public Key (PEM SPKI or JWK JSON for ${decoded.alg})`}
                      </label>
                      {decoded.alg.startsWith('HS') && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                          <input
                            type="checkbox"
                            checked={secretIsBase64}
                            onChange={(e) => setSecretIsBase64(e.target.checked)}
                            className="accent-emerald-500"
                          />
                          <span>Secret is Base64URL</span>
                        </label>
                      )}
                    </div>
                    <textarea
                      rows={7}
                      value={verifyKey}
                      onChange={(e) => setVerifyKey(e.target.value)}
                      spellCheck={false}
                      placeholder={
                        decoded.alg.startsWith('HS')
                          ? 'Enter HMAC shared secret (kept strictly in RAM)...'
                          : '-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n\nor paste JWK JSON { "kty": "RSA", ... }'
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 font-mono text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                    <div className="mb-1 flex items-center gap-1.5 font-sans font-semibold text-slate-700 dark:text-zinc-300">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Supported Local Algorithms</span>
                    </div>
                    HMAC: HS256, HS384, HS512 • RSA: RS256, RS384, RS512, PS256 • ECDSA: ES256, ES384
                  </div>
                </div>
              </PaneCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
