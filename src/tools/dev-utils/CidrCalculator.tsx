import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Network, Split } from 'lucide-react';
import { CopyButton, DownloadButton, PaneCard } from '@/components/ui';
import { cn } from '@/lib/cn';

interface CidrDetails {
  ipInt: number;
  prefix: number;
  maskInt: number;
  wildcardInt: number;
  networkInt: number;
  broadcastInt: number;
  firstUsableInt: number;
  lastUsableInt: number;
  totalHosts: number;
  usableHosts: number;
  classification: string;
}

const CIDR_PRESETS = [
  '10.24.0.0/20',
  '192.168.1.0/24',
  '172.16.0.0/16',
  '10.0.0.0/8',
  '203.0.113.42/28',
  '198.51.100.10/31',
];

function parseIpv4(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let acc = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    acc = ((acc << 8) | n) >>> 0;
  }
  return acc;
}

function intToIpv4(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function intToBinaryOctets(n: number): string {
  return n.toString(2).padStart(32, '0');
}

function classifyIp(ipInt: number): string {
  const first = (ipInt >>> 24) & 255;
  const second = (ipInt >>> 16) & 255;
  if (first === 10) return 'Private (RFC 1918 — Class A)';
  if (first === 172 && second >= 16 && second <= 31) return 'Private (RFC 1918 — Class B)';
  if (first === 192 && second === 168) return 'Private (RFC 1918 — Class C)';
  if (first === 127) return 'Loopback (RFC 1122)';
  if (first === 169 && second === 254) return 'Link-Local (APIPA)';
  if (first === 100 && second >= 64 && second <= 127) return 'CGNAT (RFC 6598)';
  if (first >= 224 && first <= 239) return 'Multicast (Class D)';
  return 'Public / Routable IPv4';
}

function computeCidr(raw: string): CidrDetails {
  const [ipPart, prefixPart] = raw.trim().split('/');
  const ipInt = parseIpv4(ipPart ?? '');
  if (ipInt === null) throw new Error('Invalid IPv4 address. Expected e.g. 10.24.0.0/20.');

  const prefix = prefixPart === undefined || prefixPart === '' ? 24 : Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error('CIDR prefix must be an integer between /0 and /32.');
  }

  const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const wildcardInt = ~maskInt >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | wildcardInt) >>> 0;
  const totalHosts = Math.pow(2, 32 - prefix);

  let usableHosts: number;
  let firstUsableInt: number;
  let lastUsableInt: number;

  if (prefix === 32) {
    usableHosts = 1;
    firstUsableInt = networkInt;
    lastUsableInt = networkInt;
  } else if (prefix === 31) {
    // RFC 3021 point-to-point link
    usableHosts = 2;
    firstUsableInt = networkInt;
    lastUsableInt = broadcastInt;
  } else {
    usableHosts = Math.max(0, totalHosts - 2);
    firstUsableInt = (networkInt + 1) >>> 0;
    lastUsableInt = (broadcastInt - 1) >>> 0;
  }

  return {
    ipInt,
    prefix,
    maskInt,
    wildcardInt,
    networkInt,
    broadcastInt,
    firstUsableInt,
    lastUsableInt,
    totalHosts,
    usableHosts,
    classification: classifyIp(networkInt),
  };
}

export default function CidrCalculator() {
  const [cidrInput, setCidrInput] = useState('10.24.0.0/20');
  const [splitTargetPrefix, setSplitTargetPrefix] = useState<number>(22);
  const [testIp, setTestIp] = useState('10.24.7.12');

  const calc = useMemo(() => {
    try {
      const details = computeCidr(cidrInput);
      return { ok: true as const, details, error: '' };
    } catch (err) {
      return {
        ok: false as const,
        details: null,
        error: err instanceof Error ? err.message : 'Invalid CIDR block.',
      };
    }
  }, [cidrInput]);

  const effectiveSplitPrefix = useMemo(() => {
    if (!calc.ok) return 24;
    const minPrefix = Math.min(32, calc.details.prefix + 1);
    const maxPrefix = Math.min(32, calc.details.prefix + 8); // up to 256 child subnets
    return Math.min(maxPrefix, Math.max(minPrefix, splitTargetPrefix));
  }, [calc, splitTargetPrefix]);

  const splitSubnets = useMemo(() => {
    if (!calc.ok || calc.details.prefix >= 32) return [];
    const diff = effectiveSplitPrefix - calc.details.prefix;
    const count = Math.pow(2, diff);
    const step = Math.pow(2, 32 - effectiveSplitPrefix);
    const rows: CidrDetails[] = [];
    for (let i = 0; i < count; i++) {
      const net = (calc.details.networkInt + i * step) >>> 0;
      rows.push(computeCidr(`${intToIpv4(net)}/${effectiveSplitPrefix}`));
    }
    return rows;
  }, [calc, effectiveSplitPrefix]);

  const ipMembership = useMemo(() => {
    if (!calc.ok || !testIp.trim()) return null;
    const parsed = parseIpv4(testIp);
    if (parsed === null) return { valid: false as const, inside: false };
    const inside = (parsed & calc.details.maskInt) >>> 0 === calc.details.networkInt;
    return { valid: true as const, inside };
  }, [calc, testIp]);

  const subnetsCsv = useMemo(() => {
    const header = 'subnet_cidr,network,first_usable,last_usable,broadcast,usable_hosts';
    const lines = splitSubnets.map(
      (s) =>
        `${intToIpv4(s.networkInt)}/${s.prefix},${intToIpv4(s.networkInt)},${intToIpv4(s.firstUsableInt)},${intToIpv4(s.lastUsableInt)},${intToIpv4(s.broadcastInt)},${s.usableHosts}`
    );
    return [header, ...lines].join('\n');
  }, [splitSubnets]);

  const binaryBits = calc.ok ? intToBinaryOctets(calc.details.networkInt) : '';

  return (
    <div className="space-y-4">
      {/* Input & Presets */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-zinc-700 dark:bg-zinc-950">
            <Network className="h-4 w-4 shrink-0 text-emerald-500" />
            <input
              type="text"
              value={cidrInput}
              onChange={(e) => setCidrInput(e.target.value)}
              spellCheck={false}
              placeholder="e.g. 10.24.0.0/20"
              className="w-full bg-transparent font-mono text-base font-semibold text-slate-900 focus:outline-none dark:text-zinc-100"
            />
          </div>

          {/* IP Membership Quick Tester */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-zinc-400">Test IP:</span>
            <input
              type="text"
              value={testIp}
              onChange={(e) => setTestIp(e.target.value)}
              placeholder="10.24.7.12"
              className="h-10 w-36 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
            {ipMembership && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold',
                  !ipMembership.valid
                    ? 'bg-slate-200 text-slate-500 dark:bg-zinc-800'
                    : ipMembership.inside
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                )}
              >
                {!ipMembership.valid ? (
                  'Invalid IP'
                ) : ipMembership.inside ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> In Range
                  </>
                ) : (
                  'Outside'
                )}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 dark:text-zinc-500">Presets:</span>
          {CIDR_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setCidrInput(p)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono font-medium text-slate-600 hover:border-emerald-500/40 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {!calc.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{calc.error}</span>
        </div>
      ) : (
        <>
          {/* Core Metrics Grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Canonical CIDR', `${intToIpv4(calc.details.networkInt)}/${calc.details.prefix}`],
              ['Subnet Mask', intToIpv4(calc.details.maskInt)],
              ['Wildcard Mask', intToIpv4(calc.details.wildcardInt)],
              ['Broadcast Address', intToIpv4(calc.details.broadcastInt)],
              ['First Usable Host', intToIpv4(calc.details.firstUsableInt)],
              ['Last Usable Host', intToIpv4(calc.details.lastUsableInt)],
              ['Usable Hosts', calc.details.usableHosts.toLocaleString()],
              ['Total Addresses', calc.details.totalHosts.toLocaleString()],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70"
              >
                <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{label}</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {val}
                </p>
              </div>
            ))}
          </div>

          {/* 32-Bit Binary Map */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-zinc-200">
                32-Bit Prefix Map ({calc.details.classification})
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/30 ring-1 ring-emerald-500/50" />
                  Network ({calc.details.prefix} bits)
                </span>
                <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-500/20 ring-1 ring-sky-500/40" />
                  Host ({32 - calc.details.prefix} bits)
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 font-mono text-xs">
              {[0, 8, 16, 24].map((offset) => (
                <div key={offset} className="inline-flex gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                  {binaryBits
                    .slice(offset, offset + 8)
                    .split('')
                    .map((bit, i) => {
                      const bitIdx = offset + i;
                      const isNet = bitIdx < calc.details.prefix;
                      return (
                        <span
                          key={bitIdx}
                          className={cn(
                            'flex h-6 w-5 items-center justify-center rounded-xs font-semibold',
                            isNet
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          )}
                        >
                          {bit}
                        </span>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>

          {/* Subnet Splitter */}
          {calc.details.prefix < 32 && (
            <PaneCard
              title="Subnet Splitter"
              subtitle={`Splits /${calc.details.prefix} into ${splitSubnets.length} × /${effectiveSplitPrefix} subnets`}
              className="min-h-[320px]"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300">
                    <Split className="h-3.5 w-3.5 text-emerald-500" />
                    <span>New prefix:</span>
                    <select
                      value={effectiveSplitPrefix}
                      onChange={(e) => setSplitTargetPrefix(Number(e.target.value))}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      {Array.from(
                        { length: Math.min(8, 32 - calc.details.prefix) },
                        (_, idx) => calc.details.prefix + idx + 1
                      ).map((p) => (
                        <option key={p} value={p}>
                          /{p} ({Math.pow(2, p - calc.details.prefix)} subnets)
                        </option>
                      ))}
                    </select>
                  </label>
                  <CopyButton value={subnetsCsv} label="Copy CSV" />
                  <DownloadButton
                    content={subnetsCsv}
                    filename={`subnets-${calc.details.prefix}-to-${effectiveSplitPrefix}.csv`}
                    mimeType="text/csv;charset=utf-8"
                    label="CSV"
                  />
                </div>
              }
            >
              <div className="max-h-[340px] overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">#</th>
                      <th className="px-3.5 py-2 font-medium">Subnet CIDR</th>
                      <th className="px-3.5 py-2 font-medium">Usable Host Range</th>
                      <th className="px-3.5 py-2 font-medium">Broadcast</th>
                      <th className="px-3.5 py-2 text-right font-medium">Usable IPs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono dark:divide-zinc-800/80">
                    {splitSubnets.map((sub, idx) => (
                      <tr key={sub.networkInt} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                        <td className="px-3.5 py-2 text-slate-400">{idx + 1}</td>
                        <td className="px-3.5 py-2 font-semibold text-emerald-600 dark:text-emerald-400">
                          {intToIpv4(sub.networkInt)}/{sub.prefix}
                        </td>
                        <td className="px-3.5 py-2 text-slate-700 dark:text-zinc-300">
                          {intToIpv4(sub.firstUsableInt)} — {intToIpv4(sub.lastUsableInt)}
                        </td>
                        <td className="px-3.5 py-2 text-slate-500 dark:text-zinc-400">
                          {intToIpv4(sub.broadcastInt)}
                        </td>
                        <td className="px-3.5 py-2 text-right text-slate-700 dark:text-zinc-300">
                          {sub.usableHosts.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PaneCard>
          )}
        </>
      )}
    </div>
  );
}
